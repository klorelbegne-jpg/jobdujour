import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LOGO } from '../brand';
import { formatFCFA } from '../format';
import Avatar from './ui/Avatar';
import Icon from './ui/Icon';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const linkCls =
    'relative text-sm font-medium text-slate-300 transition-colors hover:text-white';

  return (
    <nav className="sticky top-0 z-40 border-b border-white/10 bg-brand-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link to="/" className="flex shrink-0 items-center" aria-label="Job du Jour — accueil">
          <span className="flex h-10 items-center rounded-xl bg-white/95 px-2 shadow-glass">
            <img
              src={LOGO}
              alt="Job du Jour"
              className="h-8 w-auto object-contain"
              draggable="false"
            />
          </span>
        </Link>

        <div className="flex items-center gap-1 sm:gap-2">
          {!user ? (
            <>
              <Link to="/connexion" className={`${linkCls} hidden px-3 py-2 sm:inline`}>
                Connexion
              </Link>
              <Link to="/inscription" className="btn btn-accent btn-sm">
                S'inscrire
              </Link>
            </>
          ) : (
            <>
              {user.role === 'client' && (
                <>
                  <Link to="/client/tableau" className={`${linkCls} px-3 py-2`}>
                    Mes tâches
                  </Link>
                  <Link to="/client/poster" className="btn btn-accent btn-sm hidden sm:inline-flex">
                    <Icon name="plus" size={16} strokeWidth={2.5} />
                    Poster
                  </Link>
                </>
              )}
              {user.role === 'travailleur' && (
                <>
                  <Link to="/travailleur/taches" className={`${linkCls} px-3 py-2`}>
                    Tâches du jour
                  </Link>
                  <Link
                    to="/travailleur/candidatures"
                    className={`${linkCls} hidden px-3 py-2 md:inline`}
                  >
                    Candidatures
                  </Link>
                  <Link to="/travailleur/profil" className={`${linkCls} px-3 py-2`}>
                    Profil
                  </Link>
                </>
              )}
              {user.role === 'admin' && (
                <Link to="/admin" className={`${linkCls} px-3 py-2`}>
                  Administration
                </Link>
              )}

              {(user.role === 'client' || user.role === 'travailleur') && (
                <Link
                  to="/portefeuille"
                  title="Mon portefeuille"
                  className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/10"
                >
                  <Icon name="wallet" size={16} className="text-orange-300" />
                  {formatFCFA(user.solde)}
                </Link>
              )}

              <div className="ml-1 flex items-center gap-2 border-l border-white/10 pl-2 sm:pl-3">
                <Avatar
                  name={`${user.prenom} ${user.nom}`}
                  src={user.photo}
                  size="sm"
                  className="ring-2 ring-white/10"
                />
                <span className="hidden text-sm font-medium text-slate-200 sm:inline">
                  {user.prenom}
                </span>
                <button
                  onClick={handleLogout}
                  title="Déconnexion"
                  className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Icon name="logout" size={16} />
                  <span className="hidden md:inline">Déconnexion</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}