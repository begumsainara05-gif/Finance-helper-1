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
    fireEvent.change(within(dialog).getByLabelText("GSTIN-shaped identifier (15 characters)"), { target: { value: "18ABCDE1234F1Z5" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create client" }));
    expect(screen.getByText("Riverstone Supplies")).toBeInTheDocument();
  });

  it("changes an exception from open to in review", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Exceptions/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Start review" })[0]);
    expect(screen.getAllByText("In review").length).toBeGreaterThan(1);
  });
  it("keeps reconciliation files and results separate for each tax period", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Reconciliation" }));
    const period = screen.getByRole("combobox", { name: "Tax period" });
    expect(screen.getAllByText("4 rows currently loaded")).toHaveLength(2);
    fireEvent.change(period, { target: { value: "2026-10" } });
    expect(screen.getByText("Source files · October 2026")).toBeInTheDocument();
    expect(screen.getAllByText("0 rows currently loaded")).toHaveLength(2);
    fireEvent.change(period, { target: { value: "2026-11" } });
    expect(screen.getAllByText("4 rows currently loaded")).toHaveLength(2);
  });

  it("updates the report period heading when the month changes", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Reports" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Tax period" }), { target: { value: "2026-10" } });
    expect(screen.getByText("PERIOD SUMMARY · OCTOBER 2026")).toBeInTheDocument();
  });

  it("opens a client-scoped reconciliation view", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Clients" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Open" })[0]);
    expect(screen.getByText("Source files · November 2026 · Northstar Traders")).toBeInTheDocument();
    expect(screen.getByText("INV-1042")).toBeInTheDocument();
    expect(screen.queryByText("B-778")).not.toBeInTheDocument();
  });

  it("applies the compact tables setting to data tables", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const toggle = screen.getByRole("switch", { name: "Compact tables" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement).toHaveAttribute("data-compact-tables", "true");
  });

});


it("updates a demo client status and filters archived clients", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Clients" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Status for Northstar Traders" }), { target: { value: "Archived" } });
  expect(screen.getByText("Northstar Traders")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by status" }), { target: { value: "Archived" } });
  expect(screen.getByText("Northstar Traders")).toBeInTheDocument();
  expect(screen.queryByText("Meadow Retail")).not.toBeInTheDocument();
});
