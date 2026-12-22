import styles from './ErrorText.module.css'

/** The words of an error as the backend gave them, in Mono beside a red line. For a panel or an object page. */
export default function ErrorText({ children }: { children: string }) {
  return <p className={styles.error}>{children}</p>
}
