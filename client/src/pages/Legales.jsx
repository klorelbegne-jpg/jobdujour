import { Card, Icon, PageHeader } from '../components/ui';

const SECTION = 'mt-6';
const H = 'text-base font-bold text-slate-900 dark:text-slate-100';
const P = 'mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300';

export function Conditions() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader title="Conditions d'utilisation" subtitle="Les règles simples de Job du Jour" />
      <Card className="mt-4 p-6 sm:p-8">
        <section className={SECTION}>
          <h2 className={H}>1. Le service</h2>
          <p className={P}>
            Job du Jour met en relation des clients et des travailleurs à Yaoundé pour de petits travaux
            (ménage, plomberie, livraison, jardinage…). La plateforme ne réalise pas les travaux elle-même :
            elle fournit l'outil de mise en relation et la protection du paiement.
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>2. Le paiement bloqué jusqu'à la fin</h2>
          <p className={P}>
            Quand tu publies une tâche, le montant est bloqué sur ton portefeuille — il n'est pas encore versé.
            Il n'est libéré au travailleur qu'après ta validation, ou automatiquement si tu ne réponds pas
            sous 72 h. En cas de problème, ouvre un litige : un médiateur examine et décide.
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>3. Annulations</h2>
          <p className={P}>
            Avant qu'un travailleur soit assigné, le client est remboursé à 100 %. Une fois le travail commencé,
            l'annulation côté client entraîne des frais de 10 % versés au travailleur. Le travailleur peut
            annuler sans frais : le client est alors remboursé intégralement.
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>4. Comportement</h2>
          <p className={P}>
            Pas de fausses annonces, pas d'arnaques, pas de paiement en dehors de la plateforme. Les comptes
            frauduleux sont suspendus. Chaque utilisateur est responsable de la véracité des informations
            qu'il publie (photos, budget, description).
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>5. Compte et suspension</h2>
          <p className={P}>
            Un compte suspendu ne peut plus publier, postuler ni retirer. La suspension peut faire suite à
            plusieurs litiges perdus ou à un comportement signalé par la communauté.
          </p>
        </section>
        <p className="mt-8 flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
          <Icon name="file" size={14} /> Dernière mise à jour : {new Date().getFullYear()}
        </p>
      </Card>
    </div>
  );
}

export function Confidentialite() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader title="Confidentialité" subtitle="Tes données, tes règles" />
      <Card className="mt-4 p-6 sm:p-8">
        <section className={SECTION}>
          <h2 className={H}>1. Ce que nous collectons</h2>
          <p className={P}>
            Nom, prénom, numéro de téléphone, quartier, photo de profil, compétences, historique des missions
            et avis. Ta position GPS n'est utilisée que si tu l'autorises explicitement, pour calculer les
            distances vers les tâches.
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>2. Ce qui est visible par les autres</h2>
          <p className={P}>
            Ton numéro de téléphone n'est jamais affiché publiquement : le contact se fait via le numéro
            WhatsApp que tu choisis, ou le téléphone n'apparaît qu'une fois la mission acceptée, entre les
            deux parties concernées.
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>3. Messages et preuves</h2>
          <p className={P}>
            Les conversations et photos de preuve sont visibles uniquement par les participants à la mission
            et, en cas de litige, par le médiateur chargé de trancher.
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>4. Tes droits</h2>
          <p className={P}>
            Tu peux demander la correction ou la suppression de tes données à tout moment en nous contactant
            à contact@jobdujour.cm. Nous conservons l'historique des transactions pour des raisons comptables
            et de sécurité, même après suppression du compte.
          </p>
        </section>
        <section className={SECTION}>
          <h2 className={H}>5. Sécurité</h2>
          <p className={P}>
            Mots de passe chiffrés, connexions sécurisées, journalisation des actions sensibles. Aucune donnée
            n'est vendue ou partagée avec des tiers à des fins publicitaires.
          </p>
        </section>
        <p className="mt-8 flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
          <Icon name="shield" size={14} /> Dernière mise à jour : {new Date().getFullYear()}
        </p>
      </Card>
    </div>
  );
}
