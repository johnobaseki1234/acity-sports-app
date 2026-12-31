import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MatchPhotosPanel } from "./MatchPhotosPanel";
import { uploadToCloudinary } from "@/lib/cloudinary/upload";
import { addMatchPhoto } from "@/app/admin/matches/[id]/photos/actions";

vi.mock("@/lib/cloudinary/upload", () => ({ uploadToCloudinary: vi.fn() }));
vi.mock("@/app/admin/matches/[id]/photos/actions", () => ({ addMatchPhoto: vi.fn(), deleteMatchPhoto: vi.fn() }));
vi.mock("@/components/ui/RemoteImage", () => ({ RemoteImage: () => null }));

it("reuses the uploaded file and caption when a save needs a retry", async () => {
  URL.createObjectURL = vi.fn(() => "blob:demo");
  const photo = "https://res.cloudinary.com/demo/image/upload/v1/match-photos/demo.jpg";
  vi.mocked(uploadToCloudinary).mockResolvedValue(photo);
  vi.mocked(addMatchPhoto).mockResolvedValueOnce({ error: "unavailable" }).mockResolvedValueOnce({});
  const { container } = render(<MatchPhotosPanel matchId="demo" photos={[]} />);
  fireEvent.change(screen.getByLabelText("Caption (optional)"), { target: { value: "Player of the game" } });
  fireEvent.change(container.querySelector('input[type=file]')!, {
    target: { files: [new File(["demo"], "portrait.jpg", { type: "image/jpeg" })] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Retry save" }));
  await screen.findByText("Upload match photo");
  expect(uploadToCloudinary).toHaveBeenCalledTimes(1);
  expect(addMatchPhoto).toHaveBeenCalledTimes(2);
  expect(addMatchPhoto).toHaveBeenLastCalledWith("demo", photo, "Player of the game");
});
