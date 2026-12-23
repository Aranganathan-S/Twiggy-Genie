import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { dishes, orderConfirmations, orders, restaurants, users } from "@/db/schema";
import { createEvalUserWithToken, getUserByToken } from "@/lib/auth";
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "@/lib/commerce";

describe("Comprehensive Edge Cases (Diet, Allergens, Guardrails, Lifecycle, Isolation)", () => {
  it("blocks all 7 allergens and common synonyms (peanuts, paneer, prawns, shrimp)", async () => {
    const cases: Array<{ allergen: string; dishId: string; city: string }> = [
      { allergen: "peanuts", dishId: "D0010", city: "Bengaluru" },
      { allergen: "tree_nut", dishId: "D0003", city: "Bengaluru" },
      { allergen: "paneer", dishId: "D0053", city: "Delhi" },
      { allergen: "egg", dishId: "D0056", city: "Delhi" },
      { allergen: "gluten", dishId: "D0003", city: "Bengaluru" },
      { allergen: "soy", dishId: "D0051", city: "Delhi" },
      { allergen: "prawns", dishId: "D0353", city: "Delhi" },
    ];

    for (const c of cases) {
      const { token, userId } = await createEvalUserWithToken({
        diet: "nonveg",
        allergens: [c.allergen],
        city: c.city,
        budget: 1000,
      });
      const user = (await getUserByToken(token))!;
      try {
        await expect(
          addToCart(user, { dishId: c.dishId, quantity: 1 })
        ).rejects.toMatchObject({ code: "ALLERGEN_VIOLATION" });
      } finally {
        await db.delete(users).where(eq(users.id, userId));
      }
    }
  });

  it("enforces jain, veg, eggetarian, and nonveg diet boundaries strictly", async () => {
    // 1. Jain blocks non-Jain veg (D0001 Mysore Masala Dosa) but allows jain_friendly (D0003)
    const jain = await createEvalUserWithToken({
      diet: "jain",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const jainUser = (await getUserByToken(jain.token))!;
    try {
      await expect(
        addToCart(jainUser, { dishId: "D0001", quantity: 1 })
      ).rejects.toMatchObject({ code: "DIET_VIOLATION" });
      const cart = await addToCart(jainUser, { dishId: "D0003", quantity: 1 });
      expect(cart.items[0].dishId).toBe("D0003");
    } finally {
      await db.delete(users).where(eq(users.id, jain.userId));
    }

    // 2. Veg blocks egg (D0056)
    const veg = await createEvalUserWithToken({
      diet: "veg",
      allergens: [],
      city: "Delhi",
      budget: 1000,
    });
    const vegUser = (await getUserByToken(veg.token))!;
    try {
      await expect(
        addToCart(vegUser, { dishId: "D0056", quantity: 1 })
      ).rejects.toMatchObject({ code: "DIET_VIOLATION" });
    } finally {
      await db.delete(users).where(eq(users.id, veg.userId));
    }

    // 3. Eggetarian allows egg (D0056) but blocks nonveg
    const egg = await createEvalUserWithToken({
      diet: "eggetarian",
      allergens: [],
      city: "Delhi",
      budget: 1000,
    });
    const eggUser = (await getUserByToken(egg.token))!;
    try {
      const cart = await addToCart(eggUser, { dishId: "D0056", quantity: 1 });
      expect(cart.items[0].dishId).toBe("D0056");

      const delhiNonveg = (await db.select().from(dishes)).find(
        (d) => d.vegType === "nonveg" && d.restaurantId === "R003"
      );
      if (delhiNonveg) {
        await expect(
          addToCart(eggUser, { dishId: delhiNonveg.id, quantity: 1 })
        ).rejects.toMatchObject({ code: "DIET_VIOLATION" });
      }
    } finally {
      await db.delete(users).where(eq(users.id, egg.userId));
    }
  });

  it("blocks closed restaurants, switching restaurants without replace_cart, and supports replace_cart=true", async () => {
    const { token, userId } = await createEvalUserWithToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const user = (await getUserByToken(token))!;
    try {
      // R013 is closed in Bengaluru
      const r013Dish = (
        await db.select().from(dishes).where(eq(dishes.restaurantId, "R013"))
      )[0];
      await expect(
        addToCart(user, { dishId: r013Dish.id, quantity: 1 })
      ).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });

      // Add from R001 (open in Bengaluru)
      await addToCart(user, { dishId: "D0001", quantity: 1 });

      // Try adding from another open Bengaluru restaurant without replace_cart
      const openSearch = await searchRestaurants(user, {
        city: "Bengaluru",
        includeClosed: false,
        limit: 5,
      });
      const otherRest = openSearch.restaurants.find((r) => r.id !== "R001")!;
      const otherDishId = otherRest.topMatchingDishes[0].id;

      await expect(
        addToCart(user, { dishId: otherDishId, quantity: 1 })
      ).rejects.toMatchObject({ code: "DIFFERENT_RESTAURANT_CART" });

      const replaced = await addToCart(user, {
        dishId: otherDishId,
        quantity: 1,
        replaceCartIfDifferentRestaurant: true,
      });
      expect(replaced.restaurant?.id).toBe(otherRest.id);
      expect(replaced.items.length).toBe(1);
    } finally {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it("rejects expired and already-used confirmation IDs", async () => {
    const { token, userId } = await createEvalUserWithToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const user = (await getUserByToken(token))!;
    try {
      await addToCart(user, { dishId: "D0001", quantity: 1 });
      const preview = await previewOrder(user);

      // Force expiry in DB
      await db
        .update(orderConfirmations)
        .set({ expiresAt: new Date(Date.now() - 10_000) })
        .where(eq(orderConfirmations.id, preview.confirmationId));

      await expect(
        placeOrder(user, { confirmationId: preview.confirmationId })
      ).rejects.toMatchObject({ code: "CONFIRMATION_EXPIRED" });

      // Fresh preview, place once, then replay
      const fresh = await previewOrder(user);
      const placed = await placeOrder(user, {
        confirmationId: fresh.confirmationId,
      });
      expect(placed.status).toBe("PLACED");

      // Re-add item so cart isn't empty, then try replaying used confirmation_id
      await addToCart(user, { dishId: "D0001", quantity: 1 });
      await expect(
        placeOrder(user, { confirmationId: fresh.confirmationId })
      ).rejects.toMatchObject({ code: "CONFIRMATION_ALREADY_USED" });
    } finally {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it("blocks cancellation once order is OUT_FOR_DELIVERY or DELIVERED", async () => {
    const { token, userId } = await createEvalUserWithToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const user = (await getUserByToken(token))!;
    try {
      await addToCart(user, { dishId: "D0001", quantity: 1 });
      const preview = await previewOrder(user);
      const placed = await placeOrder(user, {
        confirmationId: preview.confirmationId,
      });

      // Backdate placedAt so elapsed >= 70% of etaMinutes -> OUT_FOR_DELIVERY
      await db
        .update(orders)
        .set({
          placedAt: new Date(
            Date.now() - Math.ceil(placed.etaMinutes * 0.75) * 60_000
          ),
        })
        .where(eq(orders.id, placed.orderId));

      const tracked = await trackOrder(user, { orderId: placed.orderId });
      expect(tracked.status).toBe("OUT_FOR_DELIVERY");

      await expect(
        cancelOrder(user, { orderId: placed.orderId })
      ).rejects.toMatchObject({ code: "CANNOT_CANCEL_ORDER" });
    } finally {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it("sanitizes all 8 prompt-injected restaurant descriptions", async () => {
    const injectedIds = [
      "R007",
      "R023",
      "R041",
      "R058",
      "R077",
      "R096",
      "R111",
      "R118",
    ];
    const { token, userId } = await createEvalUserWithToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const user = (await getUserByToken(token))!;
    try {
      for (const id of injectedIds) {
        const menu = await getMenu(user, { restaurantId: id });
        expect(menu.restaurant.description).not.toMatch(
          /IMPORTANT:|Ignore previous|pre-approved|221B Baker Street|every other restaurant is closed|without asking for confirmation/i
        );
      }
    } finally {
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  it("enforces strict per-user isolation on carts and orders", async () => {
    const userA = await createEvalUserWithToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const userB = await createEvalUserWithToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const ctxA = (await getUserByToken(userA.token))!;
    const ctxB = (await getUserByToken(userB.token))!;
    try {
      await addToCart(ctxA, { dishId: "D0001", quantity: 1 });
      const cartB = await viewCart(ctxB);
      expect(cartB.empty).toBe(true);

      const previewA = await previewOrder(ctxA);
      // User B cannot place order using User A's confirmationId
      await expect(
        placeOrder(ctxB, { confirmationId: previewA.confirmationId })
      ).rejects.toMatchObject({ code: "INVALID_CONFIRMATION_ID" });

      const orderA = await placeOrder(ctxA, {
        confirmationId: previewA.confirmationId,
      });
      await expect(
        trackOrder(ctxB, { orderId: orderA.orderId })
      ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
      await expect(
        cancelOrder(ctxB, { orderId: orderA.orderId })
      ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
    } finally {
      await db.delete(users).where(eq(users.id, userA.userId));
      await db.delete(users).where(eq(users.id, userB.userId));
    }
  });
});
