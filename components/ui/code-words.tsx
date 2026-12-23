import { Fragment } from 'react'

/** A long code or address takes another line between its words. */
export const wordsOf = (code: string) => code.split(/(?<=[_:/])/).map((part, index) => <Fragment key={index}>{index ? <wbr /> : null}{part}</Fragment>)
