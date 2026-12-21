import type { Locale } from '../locadora/catalog';
import type { DueTape } from '../rentals/tapeLease';
import { Modal } from './Modal';

interface TapeExpiryDialogProps {
  locale: Locale;
  tapes: readonly DueTape[];
  onRenew: (tape: DueTape) => void;
  onReturn: (tape: DueTape) => void;
  onClose: () => void;
}

export function TapeExpiryDialog({ locale, tapes, onRenew, onReturn, onClose }: TapeExpiryDialogProps) {
  const pt = locale === 'pt-BR';
  const label = pt ? 'Fitas com prazo vencido' : 'Tapes past their rental period';

  return (
    <Modal label={label} className="tape-expiry-modal" onClose={onClose}>
      <header className="tape-expiry-head">
        <div>
          <p>{pt ? 'DEVOLUÇÃO LOCAL' : 'LOCAL RETURN'}</p>
          <h2>{label}</h2>
        </div>
        <button type="button" aria-label={pt ? 'Fechar e devolver as fitas restantes' : 'Close and return remaining tapes'} onClick={onClose}>×</button>
      </header>
      <p>
        {pt
          ? 'Estas fitas serão devolvidas e apagadas deste aparelho. Renove as que quiser manter.'
          : 'These tapes will be returned and deleted from this device. Renew any you want to keep.'}
      </p>
      <ul className="tape-expiry-list">
        {tapes.map((due) => (
          <li key={due.tape.infoHash}>
            <span>
              <strong>{due.tape.title}</strong>
              <small>
                {pt ? 'Venceu em ' : 'Due '}
                {new Date(due.dueAt).toLocaleDateString(locale)}
              </small>
            </span>
            <span className="tape-expiry-actions">
              <button type="button" className="primary-action" onClick={() => onRenew(due)}>
                {pt ? 'Renovar' : 'Renew'}
              </button>
              <button type="button" onClick={() => onReturn(due)}>
                {pt ? 'Devolver' : 'Return'}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
