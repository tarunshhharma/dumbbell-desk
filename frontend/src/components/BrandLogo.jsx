import React from "react";

export default function BrandLogo({ className = "h-14 w-14" }) {
  return (
    <img
      src="/logo.png?v=3"
      alt="Dumbbell Desk Logo"
      className={`${className} shrink-0 select-none object-contain transition-transform duration-300 hover:scale-105`}
    />
  );
}
