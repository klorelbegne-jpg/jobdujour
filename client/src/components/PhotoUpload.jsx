import { useRef, useState } from 'react';
import { api } from '../api';
import Avatar from './ui/Avatar';
import Icon from './ui/Icon';

// Redimensionne l'image côté navigateur (max 400px) puis l'envoie en base64.
export function resizeImage(file, max = 480) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const MAX = max;
      const ratio = Math.min(1, MAX / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * ratio);
      canvas.height = Math.round(img.height * ratio);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export default function PhotoUpload({ name, photo, size = 'lg', onUploaded }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const dataUrl = await resizeImage(file);
      const res = await api('/photo', { method: 'POST', body: JSON.stringify({ image: dataUrl }) });
      onUploaded?.(res.photo);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="group relative shrink-0"
        title="Changer la photo de profil"
      >
        <Avatar name={name} src={photo} size={size} className="ring-2 ring-white/20 transition group-hover:opacity-80" />
        <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-orange-500 text-white shadow ring-2 ring-brand-900">
          <Icon name="user" size={14} />
        </span>
      </button>
      <div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="text-sm font-semibold text-orange-300 hover:text-white"
        >
          {busy ? 'Envoi…' : photo ? 'Changer ma photo' : 'Ajouter une photo'}
        </button>
        {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
      </div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pick} />
    </div>
  );
}
