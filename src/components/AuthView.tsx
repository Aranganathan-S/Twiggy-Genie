"use client";

import { useState } from "react";
import { Utensils } from "lucide-react";
import { SUPPORTED_CITIES } from "@/lib/geo";

const ALLERGEN_OPTIONS = [
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "gluten",
  "soy",
  "shellfish",
];

export interface AuthUser {
  id: string;
  email: string | null;
  name: string;
  city: string;
  address: string;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  defaultBudget: number;
}

export function AuthView({
  onAuthenticated,
}: {
  onAuthenticated: (user: AuthUser, mcpToken: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("100 Feet Rd, Indiranagar");
  const [diet, setDiet] = useState<AuthUser["diet"]>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState(500);

  const switchMode = (nextMode: "login" | "signup") => {
    setMode(nextMode);
    setError(null);
  };

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Invalid email or password");
        onAuthenticated(data.user, data.mcpToken);
        return;
      }

      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          name,
          city,
          address,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget) || 500,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create account");
      onAuthenticated(data.user, data.mcpToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#faf8f5] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid md:grid-cols-12 bg-white rounded-xl border border-[#e6e1d8] overflow-hidden">
        {/* Left brand panel — clean, minimal editorial */}
        <div className="md:col-span-5 bg-[#0f5132] text-white p-8 sm:p-10 flex flex-col justify-center">
          <div className="w-11 h-11 rounded-lg bg-white/12 flex items-center justify-center mb-6">
            <Utensils className="w-5 h-5 text-white" />
          </div>
          <h1
            className="text-3xl sm:text-[34px] font-bold tracking-tight leading-tight"
            style={{ fontFamily: "var(--font-display), Georgia, serif" }}
          >
            Twiggy Genie
          </h1>
          <p className="mt-3 text-[#d6e7de] text-sm leading-relaxed max-w-xs">
            Order from 120 restaurants and 3,000 dishes across 6 Indian cities
            using natural conversation — tailored to your diet, allergies, and
            budget.
          </p>
        </div>

        {/* Right auth form */}
        <div className="md:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
          <div className="inline-flex w-full bg-[#f3f0ea] p-1 rounded-lg mb-6 border border-[#e6e1d8]">
            <button
              type="button"
              onClick={() => switchMode("login")}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition cursor-pointer ${
                mode === "login"
                  ? "bg-white text-[#1c1917] border border-[#e6e1d8]"
                  : "text-[#665e54] hover:text-[#1c1917]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode("signup")}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition cursor-pointer ${
                mode === "signup"
                  ? "bg-white text-[#1c1917] border border-[#e6e1d8]"
                  : "text-[#665e54] hover:text-[#1c1917]"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-[#b42318] text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="block text-xs font-medium text-[#44403c] mb-1">
                  Full Name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="w-full rounded-lg border border-[#d4cdc0] bg-white px-3.5 py-2.5 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:outline-none focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#44403c] mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-[#d4cdc0] bg-white px-3.5 py-2.5 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:outline-none focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#44403c] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-[#d4cdc0] bg-white px-3.5 py-2.5 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:outline-none focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15"
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#44403c] mb-1">
                      City
                    </label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2.5 text-sm bg-white text-[#1c1917] focus:outline-none focus:border-[#0f5132]"
                    >
                      {SUPPORTED_CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#44403c] mb-1">
                      Diet Preference
                    </label>
                    <select
                      value={diet}
                      onChange={(e) =>
                        setDiet(e.target.value as AuthUser["diet"])
                      }
                      className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2.5 text-sm bg-white text-[#1c1917] focus:outline-none focus:border-[#0f5132]"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-[#44403c] mb-1">
                      Delivery Address
                    </label>
                    <input
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2.5 text-sm text-[#1c1917] focus:outline-none focus:border-[#0f5132]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#44403c] mb-1">
                      Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={50}
                      value={defaultBudget}
                      onChange={(e) => setDefaultBudget(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2.5 text-sm text-[#1c1917] tabular-nums focus:outline-none focus:border-[#0f5132]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#44403c] mb-1.5">
                    Allergens to Exclude
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGEN_OPTIONS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium border transition capitalize cursor-pointer ${
                            active
                              ? "bg-[#fef3f2] border-[#fecdca] text-[#b42318]"
                              : "bg-[#faf8f5] border-[#e6e1d8] text-[#57534e] hover:border-[#d4cdc0]"
                          }`}
                        >
                          {a.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm transition cursor-pointer mt-1"
            >
              {loading
                ? "Please wait..."
                : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
