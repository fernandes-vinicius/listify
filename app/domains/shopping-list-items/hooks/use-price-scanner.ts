import { track } from "@vercel/analytics";
import { useState } from "react";
import { toast } from "sonner";
import {
	detectPriceFromImage,
	MissingApiKeyError,
	RateLimitError,
} from "~/domains/shopping-list-items/utils/gemini-price-scanner";
import {
	type EncodedImage,
	loadImageFromFile,
	resizeImageToBase64,
} from "~/domains/shopping-list-items/utils/price-scan-image";
import { formatCurrency } from "~/shared/lib/utils";

export type PriceScanStatus = "idle" | "processing" | "success" | "error";

export type PriceScanFailure =
	| "not_detected"
	| "rate_limited"
	| "missing_api_key"
	| "error";

export type PriceScanOutcome =
	| { ok: true; price: number }
	| { ok: false; reason: PriceScanFailure };

// Envia a imagem já codificada pro leitor e normaliza qualquer resultado
// (inclusive exceções) num `PriceScanOutcome` — usado tanto pela câmera
// embutida (PriceCameraDialog) quanto pelo fallback de câmera nativa.
// Cada tentativa vira um evento `price_scan` no Vercel Analytics.
export async function scanPriceFromImage(
	encoded: EncodedImage,
): Promise<PriceScanOutcome> {
	let outcome: PriceScanOutcome;
	try {
		const price = await detectPriceFromImage(encoded.base64, encoded.mimeType);
		outcome =
			price == null
				? { ok: false, reason: "not_detected" }
				: { ok: true, price };
	} catch (error) {
		if (error instanceof MissingApiKeyError) {
			outcome = { ok: false, reason: "missing_api_key" };
		} else if (error instanceof RateLimitError) {
			outcome = { ok: false, reason: "rate_limited" };
		} else {
			outcome = { ok: false, reason: "error" };
		}
	}

	track("price_scan", { result: outcome.ok ? "success" : outcome.reason });
	return outcome;
}

export function describePriceScanFailure(reason: PriceScanFailure): {
	title: string;
	description?: string;
} {
	switch (reason) {
		case "not_detected":
			return {
				title: "Não consegui ler o preço na foto",
				description: "Tente tirar a foto mais de perto, com boa luz.",
			};
		case "missing_api_key":
			return {
				title: "Leitor de preço não configurado",
				description: "Defina GEMINI_API_KEY no servidor pra usar esse recurso.",
			};
		case "rate_limited":
			return {
				title: "Limite de uso da IA atingido",
				description: "Tente novamente em alguns instantes.",
			};
		default:
			return {
				title: "Não foi possível ler a foto",
				description: "Confira sua conexão e tente de novo.",
			};
	}
}

// Fallback pra quando a câmera embutida não está disponível: lê um File
// vindo do `<input type="file" capture>` (câmera/galeria nativa).
export function usePriceScanner(onPriceDetected: (price: number) => void) {
	const [status, setStatus] = useState<PriceScanStatus>("idle");

	async function scanFile(file: File) {
		setStatus("processing");
		try {
			const img = await loadImageFromFile(file);
			const outcome = await scanPriceFromImage(resizeImageToBase64(img));

			if (!outcome.ok) {
				setStatus("error");
				const { title, description } = describePriceScanFailure(outcome.reason);
				toast.error(title, { description });
				return;
			}

			onPriceDetected(outcome.price);
			setStatus("success");
			toast.success(`Preço identificado: ${formatCurrency(outcome.price)}`);
		} catch {
			setStatus("error");
			toast.error("Não foi possível ler a foto");
		} finally {
			// Deixa o ícone de sucesso/erro piscar brevemente antes de voltar ao
			// estado padrão (câmera).
			setTimeout(() => setStatus("idle"), 1500);
		}
	}

	return { scanFile, status };
}
