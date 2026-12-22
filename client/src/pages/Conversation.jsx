import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/ui/Avatar';
import Icon from '../components/ui/Icon';
import { Spinner, ErrorBanner } from '../components/ui';

function formatHeure(iso) {
  const d = new Date(iso.replace(' ', 'T') + 'Z');
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function Conversation() {
  const { tacheId } = useParams();
  const { user } = useAuth();
  const [tache, setTache] = useState(null);
  const [messages, setMessages] = useState([]);
  const [texte, setTexte] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  const load = useCallback(async (silencieux = false) => {
    try {
      const [t, msgs] = await Promise.all([
        api(`/taches/${tacheId}`),
        api(`/taches/${tacheId}/messages`),
      ]);
      setTache(t);
      setMessages(msgs);
      setError('');
    } catch (e) {
      if (!silencieux) setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [tacheId]);

  useEffect(() => {
    load();
    const timer = setInterval(() => load(true), 4000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const envoyer = async (e) => {
    e?.preventDefault();
    const contenu = texte.trim();
    if (!contenu || sending) return;
    setSending(true);
    setError('');
    try {
      const msg = await api(`/taches/${tacheId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ contenu }),
      });
      setMessages((prev) => [...prev, msg]);
      setTexte('');
      textareaRef.current?.focus();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (loading) return <Spinner label="Ouverture de la discussion…" />;

  if (!tache) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="card p-10 text-center">
          <p className="text-slate-600 dark:text-slate-300">{error || 'Discussion introuvable'}</p>
          <Link to="/" className="btn btn-secondary btn-md mt-5">
            Retour à l'accueil
          </Link>
        </div>
      </div>
    );
  }

  // L'interlocuteur : le client si j'ai la casquette travailleur, sinon le travailleur.
  const interlocuteur =
    user?.role === 'client'
      ? {
          nom: `${tache.travailleur_prenom || ''} ${tache.travailleur_nom || ''}`.trim() || 'Travailleur',
          photo: tache.travailleur_photo,
        }
      : { nom: `${tache.client_prenom || ''} ${tache.client_nom || ''}`.trim() || 'Client', photo: null };

  return (
    <div className="mx-auto flex max-w-3xl flex-col px-4 py-6" style={{ minHeight: 'calc(100vh - 8rem)' }}>
      {/* En-tête */}
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-800 p-3 shadow-card">
        <Avatar name={interlocuteur.nom} src={interlocuteur.photo} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-slate-900 dark:text-slate-100">{interlocuteur.nom}</p>
          <Link
            to={user?.role === 'travailleur' ? `/travailleur/taches/${tacheId}` : '/client/tableau'}
            className="truncate text-xs text-slate-500 dark:text-slate-400 hover:text-brand-700 dark:hover:text-brand-300"
          >
            {tache.titre}
          </Link>
        </div>
        <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 ring-1 ring-inset ring-emerald-600/20 sm:inline-flex">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          En ligne
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto rounded-2xl border border-slate-200 dark:border-ink-700 bg-slate-50/60 dark:bg-ink-800/60 p-4 sm:p-5">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 dark:bg-brand-900/50 text-brand-600">
              <Icon name="message" size={26} />
            </div>
            <p className="font-semibold text-slate-700 dark:text-slate-300">Aucun message pour le moment</p>
            <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">
              Discuter permet de préciser les détails de la mission en toute confidentialité.
            </p>
          </div>
        )}
        {messages.map((m, i) => {
          const showName = !m.moi && (i === 0 || messages[i - 1].expediteur_id !== m.expediteur_id);
          return (
            <div key={m.id} className={`flex ${m.moi ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[82%] sm:max-w-[70%] ${m.moi ? 'items-end' : 'items-start'} flex flex-col`}>
                {showName && (
                  <span className="mb-1 ml-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {m.expediteur_prenom} {m.expediteur_nom}
                  </span>
                )}
                <div
                  className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
                    m.moi
                      ? 'rounded-br-md bg-gradient-brand text-white'
                      : 'rounded-bl-md border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{m.contenu}</p>
                </div>
                <span className={`mt-1 px-1 font-mono text-[10px] text-slate-400 dark:text-slate-500 ${m.moi ? 'text-right' : ''}`}>
                  {formatHeure(m.date_creation)}
                </span>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <ErrorBanner className="mt-3">{error}</ErrorBanner>

      {/* Saisie */}
      <form onSubmit={envoyer} className="mt-3 flex items-end gap-2">
        <textarea
          ref={textareaRef}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              envoyer();
            }
          }}
          rows={1}
          maxLength={1000}
          placeholder="Écrire un message… (Entrée pour envoyer)"
          className="input max-h-32 min-h-[46px] flex-1 resize-none py-3"
        />
        <button
          type="submit"
          disabled={!texte.trim() || sending}
          className="btn btn-accent btn-md h-[46px] w-[46px] shrink-0 !px-0"
          title="Envoyer"
        >
          <Icon name="send" size={18} />
        </button>
      </form>
      <p className="mt-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
        Conversation privée — visible uniquement par vous et votre interlocuteur.
      </p>
    </div>
  );
}
