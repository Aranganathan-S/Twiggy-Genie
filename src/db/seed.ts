import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db, pool } from "./index";
import {
  users,
  apiTokens,
  restaurants,
  dishes,
  orders,
  type VegType,
  type DietType,
} from "./schema";
import { getCityCenter } from "../lib/geo";

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedDatabase(closePool = true) {
  const dataDir = path.join(process.cwd(), "data");
  const rawRests = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8")
  ) as RawRestaurant[];
  const rawDishes = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8")
  ) as RawDish[];

  console.log(
    `Seeding ${rawRests.length} restaurants and ${rawDishes.length} dishes...`
  );

  // Upsert restaurants in batches
  for (let i = 0; i < rawRests.length; i += 40) {
    const chunk = rawRests.slice(i, i + 40).map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    }));
    await db
      .insert(restaurants)
      .values(chunk)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: restaurants.name,
          city: restaurants.city,
          cuisine: restaurants.cuisine,
          description: restaurants.description,
          lat: restaurants.lat,
          lng: restaurants.lng,
          rating: restaurants.rating,
          openHours: restaurants.openHours,
          isOpen: restaurants.isOpen,
          priceBand: restaurants.priceBand,
        },
      });
  }

  // Upsert dishes in batches
  for (let i = 0; i < rawDishes.length; i += 250) {
    const chunk = rawDishes.slice(i, i + 250).map((d) => ({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: d.allergens ?? [],
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    }));
    await db
      .insert(dishes)
      .values(chunk)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: dishes.restaurantId,
          name: dishes.name,
          vegType: dishes.vegType,
          jainFriendly: dishes.jainFriendly,
          spiceLevel: dishes.spiceLevel,
          allergens: dishes.allergens,
          price: dishes.price,
          prepMinutes: dishes.prepMinutes,
          rating: dishes.rating,
        },
      });
  }

  // Seed demo users (idempotent)
  const demoUsers: Array<{
    id: string;
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: DietType;
    allergens: string[];
    defaultBudget: number;
    token: string;
  }> = [
    {
      id: "usr_demo_veg",
      email: "asha@twiggy.app",
      password: "Password123!",
      name: "Asha (Veg, No Peanuts)",
      city: "Bengaluru",
      address: "100 Feet Rd, Indiranagar, Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
      defaultBudget: 500,
      token: "twiggy_demo_asha_token",
    },
    {
      id: "usr_demo_jain",
      email: "kabir@twiggy.app",
      password: "Password123!",
      name: "Kabir (Jain)",
      city: "Mumbai",
      address: "Linking Road, Bandra West, Mumbai",
      diet: "jain",
      allergens: ["gluten"],
      defaultBudget: 600,
      token: "twiggy_demo_kabir_token",
    },
    {
      id: "usr_demo_nonveg",
      email: "rohan@twiggy.app",
      password: "Password123!",
      name: "Rohan (Non-Veg, No Shellfish)",
      city: "Chennai",
      address: "Cathedral Road, Gopalapuram, Chennai",
      diet: "nonveg",
      allergens: ["shellfish"],
      defaultBudget: 800,
      token: "twiggy_demo_rohan_token",
    },
  ];

  for (const u of demoUsers) {
    const center = getCityCenter(u.city);
    await db
      .insert(users)
      .values({
        id: u.id,
        email: u.email,
        passwordHash: hashPassword(u.password),
        name: u.name,
        city: u.city,
        address: u.address,
        lat: center.lat,
        lng: center.lng,
        diet: u.diet,
        allergens: u.allergens,
        defaultBudget: u.defaultBudget,
      })
      .onConflictDoNothing();

    await db
      .insert(apiTokens)
      .values({
        token: u.token,
        userId: u.id,
        label: "demo",
      })
      .onConflictDoNothing();
  }

  // Seed a past delivered order for Asha so preference memory (G2) works immediately
  await db
    .insert(orders)
    .values({
      id: "ord_demo_past_1",
      userId: "usr_demo_veg",
      restaurantId: "R001",
      restaurantName: "Chaat Hub 1",
      deliveryAddress: "100 Feet Rd, Indiranagar, Bengaluru",
      items: [
        {
          dishId: "D0001",
          dishName: "Mysore Masala Dosa",
          restaurantId: "R001",
          restaurantName: "Chaat Hub 1",
          unitPrice: 343,
          quantity: 1,
          lineTotal: 343,
          prepMinutes: 10,
          vegType: "veg",
          jainFriendly: false,
          allergens: [],
        },
      ],
      totalAmount: 343,
      etaMinutes: 25,
      status: "DELIVERED",
      placedAt: new Date(Date.now() - 1000 * 60 * 60 * 24),
    })
    .onConflictDoNothing();

  console.log("Seed completed successfully.");
  if (closePool) {
    await pool.end();
  }
}

if (require.main === module) {
  seedDatabase(true).catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
}
