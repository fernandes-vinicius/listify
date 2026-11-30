import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useCallback, useEffect, useRef, useState } from "react";

import {
	describePriceScanFailure,
	type PriceScanFailure,
	scanPriceFromImage,
} from "~/domains/shopping-list-items/hooks/use-price-scanner";
import { captureVideoFrameToBase64 } from "~/domains/shopping-list-items/utils/price-scan-image";
import { Camera, Loader2, XIcon } from "~/shared/components/icons";
import { Button } from "~/shared/components/ui/button";
import { formatCurrency } from "~/shared/lib/utils";

type CameraState =
	| { kind: "starting" }
	| { kind: "live" }
	| { kind: "unavailable" }
	| { kind: "processing"; photo: string }
	| { kind: "detected"; photo: string; price: number }
	| { kind: "failed"; photo: string; reason: PriceScanFailure };

interface PriceCameraDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onConfirm: (price: number) => void;
	// Abre a câmera/galeria nativa quando a câmera embutida não funciona
	// (sem permissão, navegador antigo, sem câmera traseira etc.).
	onUseNativeCamera: () => void;
	confirmLabel?: string;
}

export function canUseInAppCamera(): boolean {
	return (
		typeof navigator !== "undefined" &&
		typeof navigator.mediaDevices?.getUserMedia === "function"
	);
}

// Câmera embutida no próprio app (getUserMedia + <video>) em vez do
// `<input type="file" capture>`. Com o input nativo, o Android abre o app de
// câmera do sistema por cima do navegador e, em celular com pouca memória,
// o sistema mata a aba do app no meio do caminho — ao voltar, a página
// recarrega do zero, o drawer some e a foto é perdida. Aqui a aba nunca sai
// de primeiro plano, então nada é perdido.
//
// Pra pesar o mínimo possível: pede um stream em resolução moderada, captura
// um único frame já reduzido pra 1024px e desliga a câmera imediatamente
// depois da foto (antes mesmo de mandar pra IA).
export function PriceCameraDialog({
	open,
	onOpenChange,
	onConfirm,
	onUseNativeCamera,
	confirmLabel = "Usar este preço",
}: PriceCameraDialogProps) {
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const [state, setState] = useState<CameraState>({ kind: "starting" });

	// O <video> vive dentro do Portal, que pode montar depois do efeito que
	// pede a câmera — por isso o stream é ligado tanto aqui quanto no ref
	// callback do elemento, o que acontecer por último.
	const attachStream = useCallback((video: HTMLVideoElement | null) => {
		const stream = streamRef.current;
		if (!video || !stream || video.srcObject === stream) return;
		video.srcObject = stream;
		video.play().catch(() => {});
	}, []);

	const stopStream = useCallback(() => {
		for (const track of streamRef.current?.getTracks() ?? []) track.stop();
		streamRef.current = null;
		if (videoRef.current) videoRef.current.srcObject = null;
	}, []);

	const startStream = useCallback(async () => {
		setState({ kind: "starting" });
		stopStream();
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				video: {
					facingMode: { ideal: "environment" },
					width: { ideal: 1280 },
					height: { ideal: 720 },
				},
				audio: false,
			});
			streamRef.current = stream;
			attachStream(videoRef.current);
			setState({ kind: "live" });
		} catch {
			stopStream();
			setState({ kind: "unavailable" });
		}
	}, [attachStream, stopStream]);

	useEffect(() => {
		if (!open) return;
		if (!canUseInAppCamera()) {
			setState({ kind: "unavailable" });
			return;
		}
		startStream();
		return stopStream;
	}, [open, startStream, stopStream]);

	// Se o usuário trocar de app com a câmera aberta, solta a câmera (o
	// Android costuma matar abas que seguram câmera em segundo plano) e
	// religa ao voltar.
	useEffect(() => {
		if (!open) return;
		function handleVisibility() {
			if (document.visibilityState === "hidden") {
				stopStream();
			} else if (streamRef.current === null && state.kind === "live") {
				startStream();
			}
		}
		document.addEventListener("visibilitychange", handleVisibility);
		return () =>
			document.removeEventListener("visibilitychange", handleVisibility);
	}, [open, state.kind, startStream, stopStream]);

	async function handleCapture() {
		const video = videoRef.current;
		if (!video) return;

		let encoded: ReturnType<typeof captureVideoFrameToBase64>;
		try {
			encoded = captureVideoFrameToBase64(video);
		} catch {
			return;
		}
		stopStream();

		const photo = `data:${encoded.mimeType};base64,${encoded.base64}`;
		setState({ kind: "processing", photo });

		const outcome = await scanPriceFromImage(encoded);
		setState(
			outcome.ok
				? { kind: "detected", photo, price: outcome.price }
				: { kind: "failed", photo, reason: outcome.reason },
		);
	}

	function handleOpenChange(next: boolean) {
		if (!next) stopStream();
		onOpenChange(next);
	}

	const photo = "photo" in state ? state.photo : null;
	const failure =
		state.kind === "failed" ? describePriceScanFailure(state.reason) : null;

	return (
		<DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Popup
					data-slot="price-camera"
					className="fixed inset-0 z-[60] flex flex-col bg-black text-white outline-none"
				>
					<div className="flex items-center justify-between p-4">
						<DialogPrimitive.Title className="font-medium text-base">
							Fotografar preço
						</DialogPrimitive.Title>
						<DialogPrimitive.Close
							render={
								<Button
									variant="ghost"
									size="icon-sm"
									className="text-white hover:bg-white/10 hover:text-white"
								/>
							}
						>
							<XIcon />
							<span className="sr-only">Fechar câmera</span>
						</DialogPrimitive.Close>
					</div>

					<div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
						<video
							ref={(el) => {
								videoRef.current = el;
								attachStream(el);
							}}
							playsInline
							muted
							autoPlay
							className={
								photo || state.kind === "unavailable"
									? "hidden"
									: "h-full w-full object-cover"
							}
						/>
						{photo && (
							<img
								src={photo}
								alt="Foto capturada"
								className="h-full w-full object-contain"
							/>
						)}

						{state.kind === "live" && (
							<div
								aria-hidden
								className="-translate-y-1/2 pointer-events-none absolute inset-x-8 top-1/2 h-40 rounded-2xl border-2 border-white/70 border-dashed"
							/>
						)}

						{state.kind === "starting" && (
							<Loader2 className="absolute size-8 animate-spin" />
						)}

						{state.kind === "processing" && (
							<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60">
								<Loader2 className="size-8 animate-spin" />
								<p className="text-sm">Lendo o preço…</p>
							</div>
						)}

						{state.kind === "unavailable" && (
							<div className="flex max-w-xs flex-col items-center gap-2 p-6 text-center">
								<Camera className="size-8 opacity-70" />
								<p className="font-medium">Não deu pra abrir a câmera aqui</p>
								<p className="text-sm text-white/70">
									Libere o acesso à câmera nas permissões do navegador ou use a
									câmera do sistema.
								</p>
							</div>
						)}
					</div>

					<div className="flex flex-col gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
						{state.kind === "live" && (
							<>
								<p className="text-center text-sm text-white/70">
									Enquadre a etiqueta de preço
								</p>
								<button
									type="button"
									aria-label="Tirar foto"
									onClick={handleCapture}
									className="mx-auto size-16 rounded-full border-4 border-white bg-white/20 transition active:scale-95 active:bg-white/60"
								/>
							</>
						)}

						{state.kind === "detected" && (
							<>
								<p className="text-center text-sm text-white/70">
									Preço identificado
								</p>
								<p className="text-center font-bold text-3xl">
									{formatCurrency(state.price)}
								</p>
								<div className="grid grid-cols-2 gap-2">
									<Button
										type="button"
										variant="outline"
										className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
										onClick={startStream}
									>
										Tirar outra
									</Button>
									<Button
										type="button"
										onClick={() => {
											stopStream();
											onConfirm(state.price);
											onOpenChange(false);
										}}
									>
										{confirmLabel}
									</Button>
								</div>
							</>
						)}

						{failure && (
							<>
								<div className="text-center">
									<p className="font-medium">{failure.title}</p>
									{failure.description && (
										<p className="text-sm text-white/70">
											{failure.description}
										</p>
									)}
								</div>
								<Button type="button" onClick={startStream}>
									Tentar de novo
								</Button>
							</>
						)}

						{state.kind === "unavailable" && (
							<Button
								type="button"
								onClick={() => {
									onOpenChange(false);
									onUseNativeCamera();
								}}
							>
								Usar câmera do sistema
							</Button>
						)}
					</div>
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
