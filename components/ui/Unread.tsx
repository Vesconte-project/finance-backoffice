import UnreadPanel, { type UnreadProps } from './UnreadPanel'

/** Why something was not read, and what to do about it. An object that does not exist has the words of its page. */
export default function Unread({ reading, invalid, ...props }: UnreadProps) {
  // The words of a refusal go to the browser only when they are shown.
  const safe = reading.state === 'invalid' ? { ...reading, message: props.clearHref === undefined ? null : invalid ?? reading.message } : reading
  return <UnreadPanel {...props} reading={safe} />
}
