import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceScanButton } from "./price-scan-button";

vi.mock("@vercel/analytics", () => ({ track: vi.fn() }));

function stubCamera() {
	const stopTrack = vi.fn();
	const stream = { getTracks: () => [{ stop: stopTrack }] };
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
	});
	vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
	vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(
		1280,
	);
	vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(
		720,
	);
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
		drawImage: vi.fn(),
	} as unknown as CanvasRenderingContext2D);
	vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
		"data:image/jpeg;base64,AAAA",
	);
	return { stopTrack };
}

describe("PriceScanButton — câmera embutida", () => {
	beforeEach(() => {
		window.localStorage.setItem("listify:price-scan-unlocked", "true");
	});

	afterEach(() => {
		window.localStorage.clear();
		// biome-ignore lint/performance/noDelete: remove o stub de teste
		delete (navigator as { mediaDevices?: unknown }).mediaDevices;
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("abre a câmera dentro do app (sem input nativo), lê o preço e confirma", async () => {
		const { stopTrack } = stubCamera();
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ price: 12.9 }), { status: 200 }),
				),
		);
		const nativeClick = vi.spyOn(HTMLInputElement.prototype, "click");
		const onPriceDetected = vi.fn();
		const user = userEvent.setup();
		render(
			<PriceScanButton
				onPriceDetected={onPriceDetected}
				confirmLabel="Registrar preço"
			/>,
		);

		await user.click(screen.getByRole("button", { name: /ler preço/i }));
		await user.click(await screen.findByRole("button", { name: "Tirar foto" }));

		// A câmera é desligada logo após a foto, antes da resposta da IA.
		expect(stopTrack).toHaveBeenCalled();
		expect(await screen.findByText("R$ 12,90")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Registrar preço" }));

		expect(onPriceDetected).toHaveBeenCalledWith(12.9);
		expect(nativeClick).not.toHaveBeenCalled();
	});

	it("sem permissão de câmera: oferece a câmera do sistema como alternativa", async () => {
		stubCamera();
		vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(
			new DOMException("negado", "NotAllowedError"),
		);
		const nativeClick = vi
			.spyOn(HTMLInputElement.prototype, "click")
			.mockImplementation(() => {});
		const user = userEvent.setup();
		render(<PriceScanButton onPriceDetected={vi.fn()} />);

		await user.click(screen.getByRole("button", { name: /ler preço/i }));
		await user.click(
			await screen.findByRole("button", { name: "Usar câmera do sistema" }),
		);

		expect(nativeClick).toHaveBeenCalledTimes(1);
	});
});
