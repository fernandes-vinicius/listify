import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";

const EDIT_TARGETS = ["price"] as const;
export type ItemEditTarget = (typeof EDIT_TARGETS)[number];

// Guarda na URL qual item está aberto pra edição (?item=<id>&edit=price).
// Se o navegador recarregar a página com o drawer aberto — o que acontece em
// celular com pouca memória quando o app de câmera do sistema é aberto por
// cima (fallback do PriceScanButton) —, o drawer reabre sozinho no mesmo
// item em vez de jogar o usuário de volta pra lista.
export function useEditingItem() {
	const [{ item, edit }, setState] = useQueryStates({
		item: parseAsString,
		edit: parseAsStringLiteral(EDIT_TARGETS),
	});

	return {
		editingItemId: item,
		editTarget: edit ?? undefined,
		openEditItem: (itemId: string, target?: ItemEditTarget) =>
			setState({ item: itemId, edit: target ?? null }),
		closeEditItem: () => setState({ item: null, edit: null }),
	};
}
