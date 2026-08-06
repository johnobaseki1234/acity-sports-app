import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContentForm } from "./ContentForm";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh, back: vi.fn() }),
}));

const insert = vi.fn().mockResolvedValue({ error: null });
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({ insert }),
  }),
}));

// MediaUpload's real implementation drives an actual Cloudinary upload —
// out of scope here. Stand in with two buttons that call onUpload the same
// way a completed upload (Cloudinary URL) or a hand-pasted external URL would.
vi.mock("@/components/admin/MediaUpload", () => ({
  MediaUpload: ({ onUpload }: { onUpload: (url: string) => void }) => (
    <div>
      <button type="button" onClick={() => onUpload("https://res.cloudinary.com/fenrix/image/upload/v1/photo.jpg")}>
        Simulate Cloudinary Upload
      </button>
      <button type="button" onClick={() => onUpload("https://evil-cdn.example.com/photo.jpg")}>
        Simulate External URL
      </button>
    </div>
  ),
}));

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  // The form's labels aren't wired to their inputs via htmlFor/id, so
  // getByLabelText can't resolve them — match on the input's placeholder.
  await user.type(screen.getByPlaceholderText("e.g. Inter-Hall Finals Kick Off Friday"), "Inter-Hall Finals Kick Off Friday");
}

describe("ContentForm image URL validation (Fix 16)", () => {
  beforeEach(() => {
    insert.mockClear();
    push.mockClear();
    refresh.mockClear();
  });

  it("rejects a non-Cloudinary image URL and does not save", async () => {
    const user = userEvent.setup();
    render(<ContentForm />);

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Simulate External URL" }));
    await user.click(screen.getByRole("button", { name: "Create Content" }));

    expect(
      screen.getByText("Image must be uploaded through the picker above — pasted or external URLs aren't accepted.")
    ).toBeInTheDocument();
    expect(insert).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("accepts a Cloudinary image URL and saves", async () => {
    const user = userEvent.setup();
    render(<ContentForm />);

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Simulate Cloudinary Upload" }));
    await user.click(screen.getByRole("button", { name: "Create Content" }));

    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ image_url: "https://res.cloudinary.com/fenrix/image/upload/v1/photo.jpg" })
    );
    expect(
      screen.queryByText("Image must be uploaded through the picker above — pasted or external URLs aren't accepted.")
    ).not.toBeInTheDocument();
    expect(push).toHaveBeenCalledWith("/admin/content");
  });

  it("saves fine with no image at all", async () => {
    const user = userEvent.setup();
    render(<ContentForm />);

    await fillRequiredFields(user);
    await user.click(screen.getByRole("button", { name: "Create Content" }));

    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ image_url: null }));
  });
});
