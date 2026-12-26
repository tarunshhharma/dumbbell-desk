import React from "react";

export default function BrandLogo({ className = "h-14 w-14" }) {
  return (
    <div className={`${className} shrink-0 overflow-hidden rounded-xl select-none transition-transform duration-300 hover:scale-105`}>
      <img
        src="/logo.jpg?v=2"
        alt="Dumbbell Desk Logo"
        className="h-full w-full object-cover scale-125"
      />
    </div>
  );
}
