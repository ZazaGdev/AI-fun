// By the key's place, because a Russian, Georgian or Greek keyboard writes another letter there, and by the letter too
// for the layouts that move the Latin ones.
export const isKey = (event, letter) => event.code === `Key${letter.toUpperCase()}` || event.key?.toLowerCase() === letter;
