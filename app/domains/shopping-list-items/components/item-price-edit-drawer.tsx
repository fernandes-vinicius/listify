import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import type { ItemFormInitialValues } from "~/domains/shopping-list-items/components/item-form-drawer";
import { PriceScanButton } from "~/domains/shopping-list-items/components/price-scan-button";
import { CurrencyInput } from "~/shared/components/currency-input";
import { Button } from "~/shared/components/ui/button";
import { Field, FieldLabel } from "~/shared/components/ui/field";
import { Input } from "~/shared/components/ui/input";
import { Label } from "~/shared/components/ui/label";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "~/shared/components/ui/sheet";
import { formatCurrency } from "~/shared/lib/utils";

function parseNumber(raw: string): number {
	return Number(raw.replace(",", ".")) || 0;
}

interface ItemPriceEditDrawerProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	listName: string;
	itemId: string;
	initialValues: ItemFormInitialValues;
}

// Edição rápida de preço: abre ao clicar no preço de um item na lista (ex:
// etiqueta divergente no mercado). Mostra só quantidade, preço e o total
// calculado — nome/unidade/status originais seguem via campos hidden
// (reaproveita o mesmo intent "edit-item" da action, sem perder esses
// dados no submit).
export function ItemPriceEditDrawer({
	open,
	onOpenChange,
	listName,
	itemId,
	initialValues,
}: ItemPriceEditDrawerProps) {
	const fetcher = useFetcher();
	const priceInputRef = useRef<HTMLInputElement>(null);
	const formRef = useRef<HTMLFormElement>(null);

	const [quantityRaw, setQuantityRaw] = useState(
		String(initialValues.quantity),
	);
	const [price, setPrice] = useState(initialValues.price);

	const submitting = fetcher.state !== "idle";
	const quantityNumber = parseNumber(quantityRaw);
	const total = quantityNumber * price;
	const canSubmit = quantityNumber > 0;

	// Preço lido pela câmera já é registrado direto (o usuário confirmou o
	// valor na tela da câmera) — sem precisar tocar em "Salvar" depois. Monta
	// o FormData a partir do form atual (quantidade + campos hidden) e só
	// sobrescreve o preço, já que o `setPrice` ainda não refletiu no input.
	function handleScannedPrice(scannedPrice: number) {
		setPrice(scannedPrice);
		const form = formRef.current;
		if (!form || !canSubmit) return;
		const formData = new FormData(form);
		formData.set("price", String(scannedPrice));
		fetcher.submit(formData, { method: "post" });
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: <>
	useEffect(() => {
		if (fetcher.data && !fetcher.data.error) {
			onOpenChange(false);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [fetcher.data]);

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent
				side="bottom"
				initialFocus={priceInputRef}
				className="mx-auto flex w-full max-w-xl flex-col rounded-t-2xl sm:min-h-auto"
			>
				<fetcher.Form
					ref={formRef}
					method="post"
					className="flex min-h-0 flex-1 flex-col"
				>
					<input type="hidden" name="intent" value="edit-item" />
					<input type="hidden" name="itemId" value={itemId} />
					<input
						type="hidden"
						name="name"
						value={initialValues.name}
						readOnly
					/>
					<input
						type="hidden"
						name="unit"
						value={initialValues.unit}
						readOnly
					/>
					<input
						type="hidden"
						name="status"
						value={initialValues.status}
						readOnly
					/>
					<input
						type="hidden"
						name="groupId"
						value={initialValues.groupId ?? "none"}
						readOnly
					/>
					<input type="hidden" name="price" value={price} readOnly />

					<SheetHeader className="p-4 text-center">
						<SheetTitle>Editar preço</SheetTitle>
						<SheetDescription>
							"{initialValues.name}" em "{listName}"
						</SheetDescription>
					</SheetHeader>

					<div className="flex flex-col gap-4 p-4">
						<div className="grid w-full grid-cols-[1fr_1.5fr_auto] items-center gap-2 sm:gap-6">
							<Field>
								<FieldLabel htmlFor="price-edit-quantity">
									Quantidade
								</FieldLabel>
								<Input
									id="price-edit-quantity"
									name="quantity"
									inputMode="decimal"
									value={quantityRaw}
									onChange={(event) => setQuantityRaw(event.target.value)}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="price-edit-price">
									Preço unitário
								</FieldLabel>
								<div className="flex gap-1.5">
									<CurrencyInput
										ref={priceInputRef}
										id="price-edit-price"
										value={price}
										onValueChange={setPrice}
										className="min-w-0 flex-1"
									/>
									<PriceScanButton
										onPriceDetected={handleScannedPrice}
										confirmLabel="Registrar preço"
									/>
								</div>
							</Field>
							<Field className="pt-1.5 pl-6">
								<Label className="flex justify-end text-muted-foreground">
									<span className="text-right">Total</span>
								</Label>
								<div className="inline-flex h-9 items-center py-1 font-medium text-base leading-none">
									{formatCurrency(total)}
								</div>
							</Field>
						</div>

						{fetcher.data?.error && (
							<p className="text-destructive text-xs">
								Não foi possível salvar. Confira os valores.
							</p>
						)}
					</div>

					<SheetFooter className="p-4">
						<Button type="submit" disabled={submitting || !canSubmit}>
							{submitting ? "Salvando…" : "Salvar"}
						</Button>
					</SheetFooter>
				</fetcher.Form>
			</SheetContent>
		</Sheet>
	);
}
