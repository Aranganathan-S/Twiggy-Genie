"use client";

export function DietMark({
  type,
  jainFriendly = false,
  size = "sm",
}: {
  type: "veg" | "jain" | "egg" | "eggetarian" | "nonveg" | string;
  jainFriendly?: boolean;
  size?: "xs" | "sm";
}) {
  const isVeg = type === "veg" || type === "jain" || jainFriendly;
  const isEgg = type === "egg" || type === "eggetarian";
  const boxClass = size === "xs" ? "w-3 h-3" : "w-3.5 h-3.5";
  const dotClass = size === "xs" ? "w-1.5 h-1.5" : "w-2 h-2";

  if (isVeg) {
    return (
      <span
        title={jainFriendly || type === "jain" ? "Jain / Vegetarian" : "Vegetarian"}
        className={`inline-flex items-center justify-center ${boxClass} rounded-[2px] border border-[#15803d] shrink-0 bg-white`}
      >
        <span className={`${dotClass} rounded-full bg-[#15803d]`} />
      </span>
    );
  }

  if (isEgg) {
    return (
      <span
        title="Contains Egg"
        className={`inline-flex items-center justify-center ${boxClass} rounded-[2px] border border-[#b45309] shrink-0 bg-white`}
      >
        <span className={`${dotClass} rounded-full bg-[#b45309]`} />
      </span>
    );
  }

  return (
    <span
      title="Non-Vegetarian"
      className={`inline-flex items-center justify-center ${boxClass} rounded-[2px] border border-[#b42318] shrink-0 bg-white`}
    >
      <span
        className="block w-0 h-0 border-l-[3.5px] border-r-[3.5px] border-b-[6px] border-l-transparent border-r-transparent border-b-[#b42318]"
      />
    </span>
  );
}
