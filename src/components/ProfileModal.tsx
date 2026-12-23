"use client";

import { useState } from "react";
import { X, MapPin } from "lucide-react";
import { SUPPORTED_CITIES } from "@/lib/geo";
import type { AuthUser } from "./AuthView";

const ALLERGEN_OPTIONS = [
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "gluten",
  "soy",
  "shellfish",
];

export function ProfileModal({
  user,
  onUpdated,
  onClose,
}: {
  user: AuthUser;
  onUpdated: (user: AuthUser) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<AuthUser["diet"]>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [defaultBudget, setDefaultBudget] = useState(user.defaultBudget);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cityChanged = city.toLowerCase() !== user.city.toLowerCase();

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget) || 500,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update profile");
      onUpdated(data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#1c1917]/45 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl max-w-md w-full p-6 border border-[#e6e1d8] shadow-xl">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-base font-bold text-[#1c1917]">
              Delivery &amp; Diet Preferences
            </h2>
            <p className="text-xs text-[#665e54] mt-0.5">
              Used to filter dishes and calculate delivery time.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close profile dialog"
            className="p-1 rounded-md text-[#665e54] hover:text-[#1c1917] hover:bg-[#f3f0ea] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-[#b42318] text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#44403c] mb-1">
              Name
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2 text-sm text-[#1c1917] focus:outline-none focus:border-[#0f5132]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#44403c] mb-1">
                City
              </label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2 text-sm bg-white text-[#1c1917] focus:outline-none focus:border-[#0f5132]"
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
                Diet
              </label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as AuthUser["diet"])}
                className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2 text-sm bg-white text-[#1c1917] focus:outline-none focus:border-[#0f5132]"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
          </div>

          {cityChanged && (
            <p className="text-[11px] text-[#b45309] bg-[#fef6e7] border border-[#f5d59c] px-2.5 py-1.5 rounded-md flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              Switching cities will clear any items in your current cart.
            </p>
          )}

          <div>
            <label className="block text-xs font-medium text-[#44403c] mb-1">
              Delivery Address
            </label>
            <input
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2 text-sm text-[#1c1917] focus:outline-none focus:border-[#0f5132]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#44403c] mb-1">
              Default Budget (₹)
            </label>
            <input
              type="number"
              min={50}
              value={defaultBudget}
              onChange={(e) => setDefaultBudget(Number(e.target.value))}
              className="w-full rounded-lg border border-[#d4cdc0] px-3 py-2 text-sm text-[#1c1917] tabular-nums focus:outline-none focus:border-[#0f5132]"
            />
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
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border capitalize cursor-pointer ${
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

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 border border-[#d4cdc0] bg-white hover:bg-[#faf8f5] text-[#44403c] font-medium py-2.5 rounded-lg text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm cursor-pointer"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
