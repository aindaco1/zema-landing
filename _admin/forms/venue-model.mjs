// Only fields rendered as inline content by the venue templates accept markup.
export const isParagraph=path=>/^(?:intro\.body\.\d+|dossier\.notes\.\d+|dossier\.faqs\.\d+\.a)$/.test(path);
