import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe("Finance Helper workspace", () => {
  it("navigates to the correct page and updates the heading", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Clients" }));
    expect(screen.getByRole("heading", { name: "Clients" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Exceptions/ }));
    expect(screen.getByRole("heading", { name: /Exceptions/ })).toBeInTheDocument();
  });

  it("offers all months across the two-year selector range", () => {
    render(<App />);
    const period = screen.getByRole("combobox", { name: "Tax period" });
    expect(within(period).getAllByRole("option")).toHaveLength(24);
    fireEvent.change(period, { target: { value: "2027-03" } });
    expect(period).toHaveValue("2027-03");
  });

  it("creates a client in the local demo workspace", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Clients" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Add client" })[0]);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Client / business name"), { target: { value: "Riverstone Supplies" } });
    fireEvent.change(within(dialog).getByLabelText("GSTIN-shaped demo identifier"), { target: { value: "18ABCDE1234F1Z5" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create client" }));
    expect(screen.getByText("Riverstone Supplies")).toBeInTheDocument();
  });

  it("changes an exception from open to in review", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Exceptions/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Start review" })[0]);
    expect(screen.getAllByText("In review").length).toBeGreaterThan(1);
  });
});
