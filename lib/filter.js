// Detecta, de forma determinística, se o pedido quer negócios SEM site ou COM site.
const NO = /\b(sem|nenhum)\s+(um\s+|o\s+|qualquer\s+)?(site|website|p[aá]gina)\b|\bn[aã]o\s+(possu\w*|tem|t[eê]m|tenha\w*|ter)\s+(um\s+|o\s+|qualquer\s+)?(site|website|p[aá]gina)\b/i;
const YES = /\b(com|possuem|possui|tem|t[eê]m|tenha|tenham)\s+(um\s+|o\s+)?(site|website)\b/i;
export const siteFilter = (t = '') => (NO.test(t) ? 'sem_site' : YES.test(t) ? 'com_site' : 'qualquer');