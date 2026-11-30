import { useRef, useState } from "react";
import {
	canUseInAppCamera,
	PriceCameraDialog,
} from "~/domains/shopping-list-items/components/price-camera-dialog";
import { PriceScanUnlockDialog } from "~/domains/shopping-list-items/components/price-scan-unlock-dialog";
import { usePriceScanner } from "~/domains/shopping-list-items/hooks/use-price-scanner";
import { isPriceScanUnlocked } from "~/domains/shopping-list-items/utils/price-scan-unlock";
import { Camera, Check, Loader2, Lock } from "~/shared/components/icons";
import { Button } from "~/shared/components/ui/button";

interface PriceScanButtonProps {
	onPriceDetected: (price: number) => void;
	// Texto do botão que confirma o preço lido na câmera embutida.
	confirmLabel?: string;
}

// Botão de câmera pro campo de preço: abre a câmera embutida no app
// (PriceCameraDialog), lê o preço da foto via IA (ver use-price-scanner.ts)
// e chama `onPriceDetected`. Se a câmera embutida não estiver disponível,
// cai pra câmera/galeria nativa via `<input type="file" capture>`.
//
// Recurso restrito por um código de 4 dígitos (ver price-scan-unlock.ts) —
// enquanto o app não tem contas de usuário, a chave do Gemini usada aqui é
// compartilhada por todo mundo, então isso funciona como um "cupom" de
// acesso. Uma vez destravado neste navegador, não pergunta o código de novo.
export function PriceScanButton({
	onPriceDetected,
	confirmLabel,
}: PriceScanButtonProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const { scanFile, status } = usePriceScanner(onPriceDetected);
	const [unlockOpen, setUnlockOpen] = useState(false);
	const [cameraOpen, setCameraOpen] = useState(false);

	function openCamera() {
		if (canUseInAppCamera()) {
			setCameraOpen(true);
		} else {
			inputRef.current?.click();
		}
	}

	function handleClick() {
		if (isPriceScanUnlocked()) {
			openCamera();
		} else {
			setUnlockOpen(true);
		}
	}

	return (
		<>
			<input
				ref={inputRef}
				type="file"
				accept="image/*"
				capture="environment"
				className="sr-only"
				onChange={(event) => {
					const file = event.target.files?.[0];
					// Permite selecionar o mesmo arquivo de novo numa próxima tentativa.
					event.target.value = "";
					if (file) scanFile(file);
				}}
			/>
			<Button
				type="button"
				variant="outline"
				size="icon"
				disabled={status === "processing"}
				aria-label="Ler preço com a câmera"
				onClick={handleClick}
			>
				{status === "processing" ? (
					<Loader2 className="animate-spin" />
				) : status === "success" ? (
					<Check />
				) : isPriceScanUnlocked() ? (
					<Camera />
				) : (
					<Lock />
				)}
			</Button>

			<PriceScanUnlockDialog
				open={unlockOpen}
				onOpenChange={setUnlockOpen}
				onUnlocked={openCamera}
			/>

			<PriceCameraDialog
				open={cameraOpen}
				onOpenChange={setCameraOpen}
				onConfirm={onPriceDetected}
				onUseNativeCamera={() => inputRef.current?.click()}
				confirmLabel={confirmLabel}
			/>
		</>
	);
}
