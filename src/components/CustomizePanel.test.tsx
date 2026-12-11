import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomizePanel } from "./CustomizePanel";
import type { GameState } from "@/game/state";

afterEach(cleanup);
/** Opens the in-game country dropdown and picks an entry, as a player would. */
const chooseCountry = (name: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: "Country to customise" }));
  fireEvent.click(screen.getByRole("option", { name: new RegExp(`^${name}`) }));
};
const fixture = () => ({ spectator: false, empires: [
  { id: 0, alive: true, cells: 10, name: "Home", color: [1, 2, 3] },
  { id: 1, alive: true, cells: 10, name: "Neighbour", color: [4, 5, 6] },
], flow: { revision: 0 } }) as unknown as GameState;

describe("country customisation", () => {
  it("applies repeated colours to the selected country without changing the other country", () => {
    const game = fixture();
    const onChanged = vi.fn();
    render(<CustomizePanel game={game} onChanged={onChanged} onClose={vi.fn()} onChangeCountry={vi.fn()} />);
    chooseCountry("Neighbour");
    fireEvent.click(screen.getByLabelText("Colour #c43a31"));
    fireEvent.click(screen.getByLabelText("Colour #dd842e"));
    expect(game.empires[1].color).toEqual([221, 132, 46]);
    expect(game.empires[0].color).toEqual([1, 2, 3]);
    expect(screen.getByLabelText("Custom colour")).toHaveAttribute("data-color", "#dd842e");
    expect(onChanged).toHaveBeenCalledTimes(2);
    fireEvent.change(screen.getByLabelText("Country name"), { target: { value: "  New   Name  " } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(game.empires[1].name).toBe("New Name");
    expect(game.empires[0].name).toBe("Home");
  });
  it("switches to the selected country only after confirmation", () => {
    const onChangeCountry = vi.fn();
    const game = { ...fixture(), phase: "play" } as unknown as GameState;
    render(<CustomizePanel game={game} onChanged={vi.fn()} onClose={vi.fn()} onChangeCountry={onChangeCountry} />);
    chooseCountry("Neighbour");
    fireEvent.click(screen.getByRole("button", { name: "Play as Neighbour" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onChangeCountry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Play as Neighbour" }));
    fireEvent.click(screen.getByRole("button", { name: "Play as this country" }));
    expect(onChangeCountry).toHaveBeenCalledWith(1);
  });
  it("offers flag tools only for the player's own country", () => {
    const game = fixture();
    const onChanged = vi.fn();
    render(<CustomizePanel game={game} onChanged={onChanged} onClose={vi.fn()} onChangeCountry={vi.fn()} />);
    chooseCountry("Neighbour");
    expect(screen.queryByRole("button", { name: "Choose flag" })).toBeNull();
    chooseCountry(game.empires[0].name);
    fireEvent.click(screen.getByRole("button", { name: "Choose flag" }));
    fireEvent.change(screen.getByLabelText("Search flags"), { target: { value: "mongol emp" } });
    fireEvent.click(screen.getByRole("button", { name: "Use flag: Mongol Empire" }));
    expect(game.empires[0].flagPick).toBeTruthy();
    expect(game.empires[1].flagPick).toBeUndefined();
    expect(onChanged).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Restore flag" }));
    expect(game.empires[0].flagPick).toBeUndefined();
  });
  it("sets a custom colour from the in-game picker's hex box without the device colour dialog", () => {
    const game = fixture();
    render(<CustomizePanel game={game} onChanged={vi.fn()} onClose={vi.fn()} onChangeCountry={vi.fn()} />);
    chooseCountry("Neighbour");
    fireEvent.click(screen.getByLabelText("Custom colour"));
    fireEvent.change(screen.getByLabelText("Custom colour: hex code"), { target: { value: "0b3d91" } });
    expect(game.empires[1].color).toEqual([11, 61, 145]);
    expect(game.empires[0].color).toEqual([1, 2, 3]);
    expect(document.querySelector('input[type="color"]')).toBeNull();
  });
});
