import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "../src/app/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({ user: null, loading: false, logout: vi.fn() }),
}));

describe("InsureCore Home Page", () => {
  it("renders flagship headline, coverage lines, and updates interactive rate preview", () => {
    render(<HomePage />);
    expect(screen.getByText(/verifiable rules/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Motor Prime Comprehensive/i).length).toBeGreaterThan(0);

    const propertyBtn = screen.getByRole("button", { name: "Home" });
    fireEvent.click(propertyBtn);
    expect(screen.getByRole("heading", { name: "GrihaRaksha Home Protection", level: 2 })).toBeInTheDocument();
  });
});
