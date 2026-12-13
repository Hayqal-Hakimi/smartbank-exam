export const KUOTA_PERCUMA = { set: 5, pdf: 3, hari: 4 } as const

export const TAJUK_KUOTA = `Percuma: ${KUOTA_PERCUMA.set} set + ${KUOTA_PERCUMA.pdf} PDF setiap ${KUOTA_PERCUMA.hari} hari`

export const ARIA_KUOTA = `Baki kuota percuma: ${KUOTA_PERCUMA.set} set, ${KUOTA_PERCUMA.pdf} PDF`
