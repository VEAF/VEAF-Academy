/** The link of a published exercise. After « # », no server logs it. */
const NAME = '#exercice='
export const linkOf = (id: number) => `${location.origin}${location.pathname}${NAME}${id}`
/** The exercise that the address asks for, if any. */
export const readLink = (hash: string): number | undefined => (/^#exercice=[1-9]\d{0,8}$/.test(hash) ? Number(hash.slice(NAME.length)) : undefined)
