import TiptapImage from "@tiptap/extension-image";
import { NodeSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { normalizeImageAlignment, type ImageAlignment } from "@/lib/article-image";

export const EditorImage = TiptapImage.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      assetId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-asset-id"),
        renderHTML: (attributes) =>
          attributes.assetId ? { "data-asset-id": attributes.assetId } : {},
      },
      tempId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-upload-temp-id"),
        renderHTML: (attributes) =>
          attributes.tempId ? { "data-upload-temp-id": attributes.tempId } : {},
      },
      alignment: {
        default: "center",
        parseHTML: (element) => normalizeImageAlignment(element.getAttribute("data-image-align")),
        renderHTML: (attributes) => {
          const alignment = normalizeImageAlignment(attributes.alignment);
          return {
            "data-image-align": alignment,
            style: `margin-left: ${alignment === "left" ? "0" : "auto"}; margin-right: ${alignment === "right" ? "0" : "auto"};`,
          };
        },
      },
    };
  },
});

export function readSelectedImage(state: EditorState) {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "image") return null;
  const attrs = selection.node.attrs;
  return {
    alt: typeof attrs.alt === "string" ? attrs.alt : "",
    caption: typeof attrs.title === "string" ? attrs.title : "",
    alignment: normalizeImageAlignment(attrs.alignment),
    pending: Boolean(attrs.tempId) || (typeof attrs.src === "string" && attrs.src.startsWith("blob:")),
  };
}

export type ImageAttributePatch = { alt?: string; title?: string; alignment?: ImageAlignment };

export function updateSelectedImage(
  state: EditorState,
  patch: ImageAttributePatch,
): Transaction | null {
  if (!readSelectedImage(state) || !(state.selection instanceof NodeSelection)) return null;
  const { from, node } = state.selection;
  const tr = state.tr.setNodeMarkup(from, undefined, { ...node.attrs, ...patch });
  // Retain the selected image when the author changes a property in the toolbar.
  return tr.setSelection(NodeSelection.create(tr.doc, from));
}
