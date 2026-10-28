import { imageFileToDataUrl, isImageUrl } from '../boards/images';

interface Props {
  imageUrl: string | undefined;
  /** For screen readers, e.g. "Science, row 3". */
  label: string;
  onChange: (imageUrl: string | undefined) => void;
}

/** The first image file in a paste or drop, if any. */
export function imageFromTransfer(data: DataTransfer | null): File | null {
  return [...(data?.files ?? [])].find((f) => f.type.startsWith('image/')) ?? null;
}

/** Turns an image file into a stored picture, telling the host if it can't be read. */
export async function pictureFromFile(file: File, onChange: (imageUrl: string) => void) {
  try {
    onChange(await imageFileToDataUrl(file));
  } catch {
    window.alert(`"${file.name}" isn't a picture this browser can open.`);
  }
}

/** A question's picture in the editor: a thumbnail to remove, or buttons to add one. */
export function PictureField({ imageUrl, label, onChange }: Props) {
  if (imageUrl) {
    return (
      <div className="editor-picture">
        <img src={imageUrl} alt={`${label} picture`} referrerPolicy="no-referrer" />
        <button className="btn btn-small btn-ghost" onClick={() => onChange(undefined)} aria-label={`Remove ${label} picture`}>
          ✕
        </button>
      </div>
    );
  }

  const askForLink = () => {
    const url = window.prompt('Paste a link to a picture (https://…):')?.trim();
    if (!url) return;
    if (isImageUrl(url) && !url.startsWith('data:')) onChange(url);
    else window.alert('That doesn\'t look like a web link. It should start with https://');
  };

  return (
    <div className="editor-picture-add" title="You can also paste or drag a picture onto this tile">
      <label className="btn btn-small btn-ghost">
        🖼 Picture
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={`${label} picture file`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void pictureFromFile(file, onChange);
          }}
        />
      </label>
      <button className="btn btn-small btn-ghost" onClick={askForLink} aria-label={`${label} picture link`}>
        🔗 Link
      </button>
    </div>
  );
}
