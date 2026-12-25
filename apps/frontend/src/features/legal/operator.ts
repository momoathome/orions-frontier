const MISSING = '[noch nicht eingetragen]';

/** Who runs this server; build variables, since the repository is public (Dockerfile). */
export const operator = {
  name: import.meta.env.VITE_OPERATOR_NAME || MISSING,
  /** Lines separated by |. */
  address: (import.meta.env.VITE_OPERATOR_ADDRESS || MISSING).split('|').map((line) => line.trim()),
  email: import.meta.env.VITE_CONTACT_EMAIL || MISSING,
  hosting: import.meta.env.VITE_HOSTING_PROVIDER || MISSING,
  mail: import.meta.env.VITE_MAIL_PROVIDER || MISSING,
};
