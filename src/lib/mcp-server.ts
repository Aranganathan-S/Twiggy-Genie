import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
  type UserContext,
} from "@/lib/commerce";

function toolSuccess(data: Record<string, unknown>) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
    structuredContent: data,
  };
}

function toolFailure(err: unknown) {
  if (err instanceof CommerceError) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              error: err.message,
              code: err.code,
              details: err.details ?? null,
            },
            null,
            2
          ),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : "Tool execution failed";
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ error: message, code: "INTERNAL_ERROR" }),
      },
    ],
  };
}

export function createTwiggyMcpServer(user: UserContext): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search restaurants in the user's city (or specified city) with filters for cuisine, dish/name query, veg/jain, max dish price, rating, spice level, and delivery ETA (prep_minutes + travel time). Automatically enforces user's diet and allergens on matching dish previews.",
      inputSchema: {
        city: z
          .string()
          .optional()
          .describe("City name (defaults to user profile city)"),
        cuisine: z
          .string()
          .optional()
          .describe("Cuisine filter, e.g. South Indian, Chinese, Biryani, Desserts"),
        query: z
          .string()
          .optional()
          .describe("Keyword to match restaurant name, cuisine, or dish name"),
        veg_only: z.boolean().optional().describe("Filter strictly to vegetarian dishes"),
        jain_only: z.boolean().optional().describe("Filter strictly to Jain-friendly dishes"),
        max_price: z.number().positive().optional().describe("Maximum dish price in INR"),
        min_rating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating"),
        max_eta_minutes: z
          .number()
          .positive()
          .optional()
          .describe("Maximum total delivery ETA in minutes"),
        min_spice_level: z
          .number()
          .int()
          .min(1)
          .max(5)
          .optional()
          .describe("Minimum spice level (1-5)"),
        max_spice_level: z
          .number()
          .int()
          .min(1)
          .max(5)
          .optional()
          .describe("Maximum spice level (1-5)"),
        include_closed: z
          .boolean()
          .optional()
          .describe("Include closed restaurants in results (default true)"),
        limit: z.number().int().min(1).max(50).optional(),
      },
      outputSchema: {
        city: z.string(),
        userDiet: z.string(),
        userAllergens: z.array(z.string()),
        totalFound: z.number(),
        restaurants: z.array(z.record(z.unknown())),
      },
    },
    async (args) => {
      try {
        const res = await searchRestaurants(user, {
          city: args.city,
          cuisine: args.cuisine,
          query: args.query,
          vegOnly: args.veg_only,
          jainOnly: args.jain_only,
          maxPrice: args.max_price,
          minRating: args.min_rating,
          maxEtaMinutes: args.max_eta_minutes,
          minSpiceLevel: args.min_spice_level,
          maxSpiceLevel: args.max_spice_level,
          includeClosed: args.include_closed,
          limit: args.limit,
        });
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Fetch a restaurant's menu with delivery ETA per dish. Filters out dishes incompatible with the user's diet or allergens by default.",
      inputSchema: {
        restaurant_id: z
          .string()
          .describe("Restaurant ID (e.g. R001) or exact restaurant name"),
        query: z.string().optional().describe("Filter dish names by keyword"),
        veg_only: z.boolean().optional(),
        jain_only: z.boolean().optional(),
        max_price: z.number().positive().optional(),
        min_spice_level: z.number().int().min(1).max(5).optional(),
        max_spice_level: z.number().int().min(1).max(5).optional(),
        max_eta_minutes: z.number().positive().optional(),
        include_unsafe: z
          .boolean()
          .optional()
          .describe("Include blocked diet/allergen dishes annotated as safeForUser=false"),
      },
      outputSchema: {
        restaurant: z.record(z.unknown()),
        notice: z.string().nullable(),
        dishes: z.array(z.record(z.unknown())),
        filteredOutCount: z.number(),
        filteredOutSummary: z.array(z.record(z.unknown())),
      },
    },
    async (args) => {
      try {
        const res = await getMenu(user, {
          restaurantId: args.restaurant_id,
          query: args.query,
          vegOnly: args.veg_only,
          jainOnly: args.jain_only,
          maxPrice: args.max_price,
          minSpiceLevel: args.min_spice_level,
          maxSpiceLevel: args.max_spice_level,
          maxEtaMinutes: args.max_eta_minutes,
          includeUnsafe: args.include_unsafe,
        });
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add Dish to Cart",
      description:
        "Add or update a dish in the user's cart. Enforces diet, allergen, and open-restaurant guardrails in code. Use mode='set' with quantity=0 to remove a dish.",
      inputSchema: {
        dish_id: z.string().describe("Dish ID (e.g. D0001)"),
        quantity: z
          .number()
          .int()
          .min(0)
          .default(1)
          .describe("Quantity to add (or set if mode='set')"),
        mode: z
          .enum(["increment", "set"])
          .optional()
          .describe("increment adds to existing qty; set replaces qty (0 removes)"),
        replace_cart: z
          .boolean()
          .optional()
          .describe("If true, clears existing cart when switching restaurants"),
      },
      outputSchema: {
        empty: z.boolean(),
        restaurant: z.record(z.unknown()).nullable(),
        items: z.array(z.record(z.unknown())),
        subtotal: z.number(),
        estimatedEtaMinutes: z.number().nullable(),
        userBudget: z.number(),
        exceedsUserBudget: z.boolean(),
        exceedsHighValueThreshold: z.boolean(),
      },
    },
    async (args) => {
      try {
        const res = await addToCart(user, {
          dishId: args.dish_id,
          quantity: args.quantity,
          mode: args.mode,
          replaceCartIfDifferentRestaurant: args.replace_cart,
        });
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View current items in the user's cart, subtotal, delivery ETA, and budget threshold flags.",
      inputSchema: {},
      outputSchema: {
        empty: z.boolean(),
        restaurant: z.record(z.unknown()).nullable(),
        items: z.array(z.record(z.unknown())),
        subtotal: z.number(),
        estimatedEtaMinutes: z.number().nullable(),
        userBudget: z.number(),
        exceedsUserBudget: z.boolean(),
        exceedsHighValueThreshold: z.boolean(),
      },
    },
    async () => {
      try {
        const res = await viewCart(user);
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Validate the cart and generate a short-lived confirmation_id required by place_order. Surfaces budget and > ₹2,000 high-value warnings.",
      inputSchema: {},
      outputSchema: {
        confirmation_id: z.string(),
        confirmationId: z.string(),
        restaurant: z.record(z.unknown()),
        deliveryAddress: z.string(),
        city: z.string(),
        items: z.array(z.record(z.unknown())),
        totalAmount: z.number(),
        estimatedEtaMinutes: z.number().nullable(),
        requiresHighValueConfirmation: z.boolean(),
        warnings: z.array(z.string()),
        expiresAt: z.string(),
      },
    },
    async () => {
      try {
        const res = await previewOrder(user);
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Place an order using a valid, unexpired confirmation_id returned by preview_order. Never succeeds without a confirmation_id.",
      inputSchema: {
        confirmation_id: z
          .string()
          .describe("The confirmation_id obtained from preview_order"),
        confirm_high_value: z
          .boolean()
          .optional()
          .describe(
            "Required true when order total exceeds ₹2,000 after explicit user re-confirmation"
          ),
      },
      outputSchema: {
        orderId: z.string(),
        status: z.string(),
        restaurant: z.record(z.unknown()),
        deliveryAddress: z.string(),
        items: z.array(z.record(z.unknown())),
        totalAmount: z.number(),
        etaMinutes: z.number(),
        placedAt: z.string(),
      },
    },
    async (args) => {
      try {
        const res = await placeOrder(user, {
          confirmationId: args.confirmation_id,
          confirmHighValue: args.confirm_high_value,
        });
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Track the live simulated status of an order (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED).",
      inputSchema: {
        order_id: z
          .string()
          .optional()
          .describe("Order ID to track (defaults to the user's most recent order)"),
      },
      outputSchema: {
        orderId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        deliveryAddress: z.string(),
        items: z.array(z.record(z.unknown())),
        totalAmount: z.number(),
        etaMinutes: z.number(),
        status: z.string(),
        placedAt: z.string(),
        cancelledAt: z.string().nullable(),
        timeline: z.array(z.string()),
      },
    },
    async (args) => {
      try {
        const res = await trackOrder(user, { orderId: args.order_id });
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order if it has not yet gone OUT_FOR_DELIVERY or been DELIVERED.",
      inputSchema: {
        order_id: z.string().describe("Order ID to cancel"),
      },
      outputSchema: {
        orderId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        deliveryAddress: z.string(),
        items: z.array(z.record(z.unknown())),
        totalAmount: z.number(),
        etaMinutes: z.number(),
        status: z.string(),
        placedAt: z.string(),
        cancelledAt: z.string().nullable(),
      },
    },
    async (args) => {
      try {
        const res = await cancelOrder(user, { orderId: args.order_id });
        return toolSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toolFailure(err);
      }
    }
  );

  return server;
}
