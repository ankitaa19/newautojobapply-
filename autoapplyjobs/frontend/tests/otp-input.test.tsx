import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { OtpInput } from "@/components/auth/otp-input";

describe("OtpInput", () => {
  it("renders exactly four cells", () => {
    render(<OtpInput value="" onChange={vi.fn()} />);

    expect(screen.getAllByRole("textbox")).toHaveLength(4);
  });

  it("supports numeric entry and auto-advance", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<OtpInput value="" onChange={onChange} />);

    const inputs = screen.getAllByRole("textbox");
    await user.type(inputs[0]!, "4");

    expect(onChange).toHaveBeenCalledWith("4");
    expect(inputs[1]).toHaveFocus();
  });

  it("supports pasting a four-digit code", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<OtpInput value="" onChange={onChange} />);

    await user.click(screen.getAllByRole("textbox")[0]!);
    await user.paste("0042");

    expect(onChange).toHaveBeenCalledWith("0042");
  });

  it("preserves a leading zero during typing", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<OtpInput value="" onChange={onChange} />);

    const inputs = screen.getAllByRole("textbox");
    await user.type(inputs[0]!, "0");
    expect(onChange).toHaveBeenLastCalledWith("0");

    rerender(<OtpInput value="0" onChange={onChange} />);
    await user.type(screen.getAllByRole("textbox")[1]!, "4");
    expect(onChange).toHaveBeenLastCalledWith("04");
  });

  it("moves back on backspace from an empty cell", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<OtpInput value="12" onChange={onChange} />);

    const inputs = screen.getAllByRole("textbox");
    await user.click(inputs[2]!);
    await user.keyboard("{Backspace}");

    expect(inputs[1]).toHaveFocus();
  });
});
