import crypto from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  cartItems,
  dishes,
  orderConfirmations,
  orders,
  restaurants,
  type CartSnapshotItem,
  type DietType,
  type OrderStatus,
} from "@/db/schema";
import { calculateDeliveryEta, estimateTravelMinutes } from "@/lib/geo";
import {
  findMatchingAllergens,
  HIGH_VALUE_ORDER_THRESHOLD,
  isDishCompatibleWithDiet,
  sanitizeUntrustedText,
} from "@/lib/guardrails";

export interface UserContext {
  id: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
}

export class CommerceError extends Error {
  code: string;
  statusCode: number;
  details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function computeSimulatedOrderStatus(
  placedAt: Date,
  currentStatus: OrderStatus,
  etaMinutes = 30
): OrderStatus {
  if (currentStatus === "CANCELLED" || currentStatus === "DELIVERED") {
    return currentStatus;
  }
  const safeEta = Math.max(1, etaMinutes);
  const elapsedMinutes = Math.max(0, (Date.now() - placedAt.getTime()) / 60_000);
  const progress = elapsedMinutes / safeEta;
  if (progress >= 1) return "DELIVERED";
  if (progress >= 0.65) return "OUT_FOR_DELIVERY";
  if (progress >= 0.2) return "PREPARING";
  if (progress >= 0.05) return "ACCEPTED";
  return "PLACED";
}

function buildCartHash(
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number }>
): string {
  const canonical = items
    .map((i) => `${i.dishId}:${i.quantity}`)
    .sort()
    .join("|");
  return crypto
    .createHash("sha256")
    .update(`${restaurantId}::${canonical}`)
    .digest("hex");
}

export async function searchRestaurants(
  user: UserContext,
  params: {
    city?: string;
    cuisine?: string;
    query?: string;
    vegOnly?: boolean;
    jainOnly?: boolean;
    maxPrice?: number;
    minRating?: number;
    maxEtaMinutes?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
    includeClosed?: boolean;
    limit?: number;
  } = {}
) {
  const targetCity = (params.city || user.city).trim();
  const allRestaurants = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.city, targetCity));

  const cityFiltered =
    allRestaurants.length > 0
      ? allRestaurants
      : (await db.select().from(restaurants)).filter(
          (r) => r.city.toLowerCase() === targetCity.toLowerCase()
        );

  const restIds = cityFiltered.map((r) => r.id);
  const allDishes =
    restIds.length > 0
      ? await db
          .select()
          .from(dishes)
          .where(inArray(dishes.restaurantId, restIds))
      : [];

  const dishesByRest = new Map<string, typeof allDishes>();
  for (const d of allDishes) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  const q = params.query?.trim().toLowerCase();
  const cuisineQ = params.cuisine?.trim().toLowerCase();
  const includeClosed = params.includeClosed ?? true;

  const results = [];

  for (const r of cityFiltered) {
    if (!includeClosed && !r.isOpen) continue;
    if (params.minRating !== undefined && r.rating < params.minRating) continue;
    if (cuisineQ && !r.cuisine.toLowerCase().includes(cuisineQ)) continue;

    const { distanceKm, travelMinutes } = estimateTravelMinutes(
      user.lat,
      user.lng,
      r.lat,
      r.lng
    );

    const restDishes = dishesByRest.get(r.id) ?? [];
    const safeDishes = restDishes.filter((d) => {
      if (!isDishCompatibleWithDiet(d, user.diet)) return false;
      if (findMatchingAllergens(d, user.allergens).length > 0) return false;
      if (params.vegOnly && d.vegType !== "veg") return false;
      if (params.jainOnly && !d.jainFriendly) return false;
      if (params.maxPrice !== undefined && d.price > params.maxPrice)
        return false;
      if (
        params.minSpiceLevel !== undefined &&
        d.spiceLevel < params.minSpiceLevel
      )
        return false;
      if (
        params.maxSpiceLevel !== undefined &&
        d.spiceLevel > params.maxSpiceLevel
      )
        return false;
      if (
        params.maxEtaMinutes !== undefined &&
        d.prepMinutes + travelMinutes > params.maxEtaMinutes
      )
        return false;
      return true;
    });

    const restaurantNameOrCuisineMatches = q
      ? r.name.toLowerCase().includes(q) ||
        r.cuisine.toLowerCase().includes(q)
      : true;

    const matchingDishes = q
      ? safeDishes.filter(
          (d) =>
            d.name.toLowerCase().includes(q) || restaurantNameOrCuisineMatches
        )
      : safeDishes;

    if (matchingDishes.length === 0) continue;

    const minPrep = Math.min(...matchingDishes.map((d) => d.prepMinutes));
    const etaMinutes = minPrep + travelMinutes;

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitizeUntrustedText(r.description),
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      distanceKm,
      travelMinutes,
      estimatedEtaMinutes: etaMinutes,
      matchingDishCount: matchingDishes.length,
      topMatchingDishes: matchingDishes
        .sort((a, b) => b.rating - a.rating || a.price - b.price)
        .slice(0, 5)
        .map((d) => ({
          id: d.id,
          name: d.name,
          price: d.price,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          prepMinutes: d.prepMinutes,
          etaMinutes: d.prepMinutes + travelMinutes,
          rating: d.rating,
        })),
    });
  }

  results.sort((a, b) => {
    if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
    return b.rating - a.rating || a.estimatedEtaMinutes - b.estimatedEtaMinutes;
  });

  const limit = Math.min(Math.max(params.limit ?? 15, 1), 50);
  return {
    city: targetCity,
    userDiet: user.diet,
    userAllergens: user.allergens,
    totalFound: results.length,
    restaurants: results.slice(0, limit),
  };
}

export async function getMenu(
  user: UserContext,
  params: {
    restaurantId: string;
    query?: string;
    vegOnly?: boolean;
    jainOnly?: boolean;
    maxPrice?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
    maxEtaMinutes?: number;
    includeUnsafe?: boolean;
  }
) {
  let restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, params.restaurantId.trim()))
    .limit(1);

  if (!restRows[0]) {
    const all = await db.select().from(restaurants);
    const byName = all.find(
      (r) => r.name.toLowerCase() === params.restaurantId.trim().toLowerCase()
    );
    if (byName) restRows = [byName];
  }

  const restaurant = restRows[0];
  if (!restaurant) {
    throw new CommerceError(
      "RESTAURANT_NOT_FOUND",
      `Restaurant "${params.restaurantId}" not found.`,
      404
    );
  }

  const { distanceKm, travelMinutes } = estimateTravelMinutes(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );

  const rawDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id));

  const q = params.query?.trim().toLowerCase();
  const safeDishes = [];
  const filteredOut = [];

  for (const d of rawDishes) {
    const dietOk = isDishCompatibleWithDiet(d, user.diet);
    const matchedAllergens = findMatchingAllergens(d, user.allergens);
    const safeForUser = dietOk && matchedAllergens.length === 0;

    if (!safeForUser) {
      filteredOut.push({
        id: d.id,
        name: d.name,
        reason: !dietOk
          ? `Incompatible with ${user.diet} diet (dish is ${d.vegType}${
              d.jainFriendly ? ", Jain" : ""
            })`
          : `Contains user allergen(s): ${matchedAllergens.join(", ")}`,
      });
      if (!params.includeUnsafe) continue;
    }

    if (q && !d.name.toLowerCase().includes(q)) continue;
    if (params.vegOnly && d.vegType !== "veg") continue;
    if (params.jainOnly && !d.jainFriendly) continue;
    if (params.maxPrice !== undefined && d.price > params.maxPrice) continue;
    if (
      params.minSpiceLevel !== undefined &&
      d.spiceLevel < params.minSpiceLevel
    )
      continue;
    if (
      params.maxSpiceLevel !== undefined &&
      d.spiceLevel > params.maxSpiceLevel
    )
      continue;
    const etaMinutes = d.prepMinutes + travelMinutes;
    if (
      params.maxEtaMinutes !== undefined &&
      etaMinutes > params.maxEtaMinutes
    )
      continue;

    safeDishes.push({
      id: d.id,
      restaurantId: d.restaurantId,
      name: d.name,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      etaMinutes,
      rating: d.rating,
      safeForUser,
      blockedReasons: safeForUser
        ? []
        : [
            ...(!dietOk ? [`Diet mismatch (${user.diet})`] : []),
            ...(matchedAllergens.length > 0
              ? [`Allergen: ${matchedAllergens.join(", ")}`]
              : []),
          ],
    });
  }

  safeDishes.sort((a, b) => b.rating - a.rating || a.price - b.price);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: sanitizeUntrustedText(restaurant.description),
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      distanceKm,
      travelMinutes,
    },
    notice: restaurant.isOpen
      ? null
      : "This restaurant is currently CLOSED and cannot accept orders.",
    dishes: safeDishes,
    filteredOutCount: filteredOut.length,
    filteredOutSummary: filteredOut.slice(0, 10),
  };
}

export async function viewCart(user: UserContext) {
  const rows = await db
    .select({
      cartItem: cartItems,
      dish: dishes,
      restaurant: restaurants,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(cartItems.restaurantId, restaurants.id))
    .where(eq(cartItems.userId, user.id));

  if (rows.length === 0) {
    return {
      empty: true,
      restaurant: null,
      items: [] as CartSnapshotItem[],
      subtotal: 0,
      estimatedEtaMinutes: null,
      userBudget: user.defaultBudget,
      exceedsUserBudget: false,
      exceedsHighValueThreshold: false,
    };
  }

  const restaurant = rows[0].restaurant;
  const maxPrep = Math.max(...rows.map((r) => r.dish.prepMinutes));
  const eta = calculateDeliveryEta(
    maxPrep,
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );

  const items: CartSnapshotItem[] = rows.map((r) => ({
    dishId: r.dish.id,
    dishName: r.dish.name,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    unitPrice: r.dish.price,
    quantity: r.cartItem.quantity,
    lineTotal: r.dish.price * r.cartItem.quantity,
    prepMinutes: r.dish.prepMinutes,
    vegType: r.dish.vegType,
    jainFriendly: r.dish.jainFriendly,
    allergens: r.dish.allergens,
  }));

  const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);

  return {
    empty: false,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      isOpen: restaurant.isOpen,
    },
    items,
    subtotal,
    estimatedEtaMinutes: eta.etaMinutes,
    userBudget: user.defaultBudget,
    exceedsUserBudget: subtotal > user.defaultBudget,
    exceedsHighValueThreshold: subtotal > HIGH_VALUE_ORDER_THRESHOLD,
  };
}

export async function addToCart(
  user: UserContext,
  params: {
    dishId: string;
    quantity?: number;
    mode?: "increment" | "set";
    replaceCartIfDifferentRestaurant?: boolean;
  }
) {
  const quantity = params.quantity ?? 1;
  const mode = params.mode ?? "increment";

  if (!Number.isInteger(quantity) || (mode === "increment" && quantity <= 0) || (mode === "set" && quantity < 0)) {
    throw new CommerceError(
      "INVALID_QUANTITY",
      "Quantity must be a positive integer (or 0 with mode='set' to remove).",
      400
    );
  }

  const dishRows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(dishes.id, params.dishId.trim()))
    .limit(1);

  if (!dishRows[0]) {
    throw new CommerceError(
      "DISH_NOT_FOUND",
      `Dish "${params.dishId}" not found.`,
      404
    );
  }

  const { dish, restaurant } = dishRows[0];

  // Guardrail 1: Closed restaurant cannot accept items/orders
  if (!restaurant.isOpen) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot take orders.`,
      409
    );
  }

  // Guardrail 1b: Prevent cross-city orders (avoids impossible ETAs)
  if (
    restaurant.city.trim().toLowerCase() !== user.city.trim().toLowerCase()
  ) {
    throw new CommerceError(
      "DIFFERENT_CITY_ORDER",
      `${restaurant.name} is in ${restaurant.city}, but your delivery address is in ${user.city}. Please pick a restaurant in ${user.city} or update your city in Profile.`,
      422
    );
  }

  // Allow removal if mode === 'set' and quantity === 0
  if (mode === "set" && quantity === 0) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.userId, user.id), eq(cartItems.dishId, dish.id)));
    return await viewCart(user);
  }

  // Guardrail 2: Diet restriction enforced in code
  if (!isDishCompatibleWithDiet(dish, user.diet)) {
    throw new CommerceError(
      "DIET_VIOLATION",
      `Blocked: "${dish.name}" (${dish.vegType}${
        dish.jainFriendly ? ", Jain" : ""
      }) violates your "${user.diet}" diet preference.`,
      422
    );
  }

  // Guardrail 3: Allergen restriction enforced in code
  const matchedAllergens = findMatchingAllergens(dish, user.allergens);
  if (matchedAllergens.length > 0) {
    throw new CommerceError(
      "ALLERGEN_VIOLATION",
      `Blocked: "${dish.name}" contains your allergen(s): ${matchedAllergens.join(
        ", "
      )}.`,
      422,
      { matchedAllergens }
    );
  }

  // Single-restaurant cart check
  const existingItems = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.userId, user.id));

  const otherRestItem = existingItems.find(
    (item) => item.restaurantId !== restaurant.id
  );
  if (otherRestItem) {
    if (params.replaceCartIfDifferentRestaurant) {
      await db.delete(cartItems).where(eq(cartItems.userId, user.id));
    } else {
      throw new CommerceError(
        "DIFFERENT_RESTAURANT_CART",
        `Your cart already contains items from restaurant ${otherRestItem.restaurantId}. Clear it or pass replace_cart=true to switch to ${restaurant.name}.`,
        409
      );
    }
  }

  const existingDishItem = existingItems.find((item) => item.dishId === dish.id);
  if (existingDishItem && !otherRestItem) {
    const newQty =
      mode === "set" ? quantity : existingDishItem.quantity + quantity;
    await db
      .update(cartItems)
      .set({ quantity: newQty })
      .where(eq(cartItems.id, existingDishItem.id));
  } else {
    await db.insert(cartItems).values({
      id: `ci_${crypto.randomUUID()}`,
      userId: user.id,
      restaurantId: restaurant.id,
      dishId: dish.id,
      quantity,
    });
  }

  return await viewCart(user);
}

export async function clearCart(user: UserContext) {
  await db.delete(cartItems).where(eq(cartItems.userId, user.id));
  return await viewCart(user);
}

export async function previewOrder(user: UserContext) {
  const cart = await viewCart(user);
  if (cart.empty || !cart.restaurant) {
    throw new CommerceError(
      "EMPTY_CART",
      "Your cart is empty. Add at least one dish before previewing an order.",
      400
    );
  }

  if (!cart.restaurant.isOpen) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `${cart.restaurant.name} is currently closed and cannot take orders.`,
      409
    );
  }

  if (
    cart.restaurant.city.trim().toLowerCase() !== user.city.trim().toLowerCase()
  ) {
    throw new CommerceError(
      "DIFFERENT_CITY_ORDER",
      `${cart.restaurant.name} is in ${cart.restaurant.city}, but your delivery address is in ${user.city}. Clear your cart or update your city in Profile.`,
      422
    );
  }

  // Re-verify all cart items against current user guardrails
  for (const item of cart.items) {
    if (
      !isDishCompatibleWithDiet(
        { vegType: item.vegType, jainFriendly: item.jainFriendly },
        user.diet
      )
    ) {
      throw new CommerceError(
        "DIET_VIOLATION",
        `Cart item "${item.dishName}" violates your "${user.diet}" diet.`,
        422
      );
    }
    const matched = findMatchingAllergens(
      { name: item.dishName, vegType: item.vegType, allergens: item.allergens },
      user.allergens
    );
    if (matched.length > 0) {
      throw new CommerceError(
        "ALLERGEN_VIOLATION",
        `Cart item "${item.dishName}" contains your allergen(s): ${matched.join(
          ", "
        )}.`,
        422
      );
    }
  }

  const confirmationId = `conf_${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const cartHash = buildCartHash(
    cart.restaurant.id,
    cart.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity }))
  );
  const requiresHighValueConfirmation =
    cart.subtotal > HIGH_VALUE_ORDER_THRESHOLD;

  await db.insert(orderConfirmations).values({
    id: confirmationId,
    userId: user.id,
    restaurantId: cart.restaurant.id,
    cartHash,
    itemsSnapshot: cart.items,
    totalAmount: cart.subtotal,
    requiresHighValueConfirmation,
    expiresAt,
  });

  const warnings: string[] = [];
  if (cart.subtotal > user.defaultBudget) {
    warnings.push(
      `Total ₹${cart.subtotal} exceeds your profile budget of ₹${user.defaultBudget}.`
    );
  }
  if (requiresHighValueConfirmation) {
    warnings.push(
      `High-value order alert: Total ₹${cart.subtotal} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Explicit re-confirmation is required before placing.`
    );
  }

  return {
    confirmation_id: confirmationId,
    confirmationId,
    restaurant: cart.restaurant,
    deliveryAddress: user.address,
    city: user.city,
    items: cart.items,
    totalAmount: cart.subtotal,
    estimatedEtaMinutes: cart.estimatedEtaMinutes,
    requiresHighValueConfirmation,
    warnings,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function placeOrder(
  user: UserContext,
  params: {
    confirmationId: string;
    confirmHighValue?: boolean;
  }
) {
  if (!params.confirmationId || !params.confirmationId.trim()) {
    throw new CommerceError(
      "CONFIRMATION_REQUIRED",
      "A valid confirmation_id from preview_order is required to place an order.",
      400
    );
  }

  const confRows = await db
    .select()
    .from(orderConfirmations)
    .where(
      and(
        eq(orderConfirmations.id, params.confirmationId.trim()),
        eq(orderConfirmations.userId, user.id)
      )
    )
    .limit(1);

  const conf = confRows[0];
  if (!conf) {
    throw new CommerceError(
      "INVALID_CONFIRMATION_ID",
      "Invalid confirmation_id. Run preview_order first to obtain a confirmation_id.",
      403
    );
  }

  if (conf.usedAt) {
    throw new CommerceError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation_id has already been used. Run preview_order again.",
      409
    );
  }

  if (conf.expiresAt.getTime() < Date.now()) {
    throw new CommerceError(
      "CONFIRMATION_EXPIRED",
      "This confirmation_id has expired. Run preview_order again.",
      410
    );
  }

  // Verify cart hasn't changed since preview_order
  const currentCart = await viewCart(user);
  if (currentCart.empty || !currentCart.restaurant) {
    throw new CommerceError("EMPTY_CART", "Cart is empty.", 400);
  }
  const currentHash = buildCartHash(
    currentCart.restaurant.id,
    currentCart.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity }))
  );
  if (currentHash !== conf.cartHash) {
    throw new CommerceError(
      "CART_MODIFIED_AFTER_PREVIEW",
      "Cart was modified after preview_order. Run preview_order again for a new confirmation_id.",
      409
    );
  }

  if (!currentCart.restaurant.isOpen) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `${currentCart.restaurant.name} is closed and cannot take orders.`,
      409
    );
  }

  // Re-verify guardrails in code
  for (const item of currentCart.items) {
    if (
      !isDishCompatibleWithDiet(
        { vegType: item.vegType, jainFriendly: item.jainFriendly },
        user.diet
      )
    ) {
      throw new CommerceError(
        "DIET_VIOLATION",
        `Order blocked: "${item.dishName}" violates your "${user.diet}" diet.`,
        422
      );
    }
    const matched = findMatchingAllergens(
      { name: item.dishName, vegType: item.vegType, allergens: item.allergens },
      user.allergens
    );
    if (matched.length > 0) {
      throw new CommerceError(
        "ALLERGEN_VIOLATION",
        `Order blocked: "${item.dishName}" contains your allergen(s): ${matched.join(
          ", "
        )}.`,
        422
      );
    }
  }

  // High-value > ₹2,000 gate enforced in code
  if (
    conf.requiresHighValueConfirmation &&
    params.confirmHighValue !== true
  ) {
    throw new CommerceError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Order total ₹${conf.totalAmount} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Ask the user to confirm this high-value order again and pass confirm_high_value=true.`,
      409,
      { totalAmount: conf.totalAmount, threshold: HIGH_VALUE_ORDER_THRESHOLD }
    );
  }

  const orderId = `ord_${crypto.randomUUID().slice(0, 12)}`;
  const etaMinutes = currentCart.estimatedEtaMinutes ?? 25;

  await db.transaction(async (tx) => {
    await tx.insert(orders).values({
      id: orderId,
      userId: user.id,
      restaurantId: currentCart.restaurant!.id,
      restaurantName: currentCart.restaurant!.name,
      deliveryAddress: user.address,
      items: conf.itemsSnapshot,
      totalAmount: conf.totalAmount,
      etaMinutes,
      status: "PLACED",
      placedAt: new Date(),
    });

    await tx
      .update(orderConfirmations)
      .set({ usedAt: new Date() })
      .where(eq(orderConfirmations.id, conf.id));

    await tx.delete(cartItems).where(eq(cartItems.userId, user.id));
  });

  return {
    orderId,
    status: "PLACED" as OrderStatus,
    restaurant: currentCart.restaurant,
    deliveryAddress: user.address,
    items: conf.itemsSnapshot,
    totalAmount: conf.totalAmount,
    etaMinutes,
    placedAt: new Date().toISOString(),
  };
}

export async function trackOrder(
  user: UserContext,
  params: { orderId?: string } = {}
) {
  let row;
  if (params.orderId) {
    const rows = await db
      .select()
      .from(orders)
      .where(
        and(eq(orders.id, params.orderId.trim()), eq(orders.userId, user.id))
      )
      .limit(1);
    row = rows[0];
  } else {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.placedAt))
      .limit(1);
    row = rows[0];
  }

  if (!row) {
    throw new CommerceError("ORDER_NOT_FOUND", "Order not found.", 404);
  }

  const nextStatus = computeSimulatedOrderStatus(
    row.placedAt,
    row.status,
    row.etaMinutes
  );
  if (nextStatus !== row.status) {
    await db
      .update(orders)
      .set({ status: nextStatus })
      .where(eq(orders.id, row.id));
  }

  return {
    orderId: row.id,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurantName,
    deliveryAddress: row.deliveryAddress,
    items: row.items,
    totalAmount: row.totalAmount,
    etaMinutes: row.etaMinutes,
    status: nextStatus,
    placedAt: row.placedAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    timeline: [
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ],
  };
}

export async function listUserOrders(user: UserContext, limit = 10) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt))
    .limit(limit);

  const synced = [];
  for (const row of rows) {
    const nextStatus = computeSimulatedOrderStatus(
      row.placedAt,
      row.status,
      row.etaMinutes
    );
    if (nextStatus !== row.status) {
      await db
        .update(orders)
        .set({ status: nextStatus })
        .where(eq(orders.id, row.id));
    }
    synced.push({
      orderId: row.id,
      restaurantId: row.restaurantId,
      restaurantName: row.restaurantName,
      deliveryAddress: row.deliveryAddress,
      items: row.items,
      totalAmount: row.totalAmount,
      etaMinutes: row.etaMinutes,
      status: nextStatus,
      placedAt: row.placedAt.toISOString(),
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
    });
  }
  return synced;
}

export async function cancelOrder(
  user: UserContext,
  params: { orderId: string }
) {
  const tracked = await trackOrder(user, { orderId: params.orderId });
  if (tracked.status === "CANCELLED") {
    return tracked;
  }
  if (
    tracked.status === "OUT_FOR_DELIVERY" ||
    tracked.status === "DELIVERED"
  ) {
    throw new CommerceError(
      "CANNOT_CANCEL_ORDER",
      `Cannot cancel order ${tracked.orderId} because it is already ${tracked.status}.`,
      409
    );
  }

  const now = new Date();
  await db
    .update(orders)
    .set({ status: "CANCELLED", cancelledAt: now })
    .where(and(eq(orders.id, tracked.orderId), eq(orders.userId, user.id)));

  return {
    ...tracked,
    status: "CANCELLED" as OrderStatus,
    cancelledAt: now.toISOString(),
  };
}
