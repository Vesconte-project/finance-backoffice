import styles from './Skeleton.module.css'

type SkeletonProps = { /** Share of the space it has, close to the text it stands for. */ width?: 'short' | 'medium' | 'long' | 'full' }

/**
 * One line of text still being read. It shows after 300 ms and says nothing: the region
 * around it carries aria-busy="true".
 */
export default function Skeleton({ width = 'medium' }: SkeletonProps) {
  return <span className={styles.skeleton} data-width={width} aria-hidden="true" />
}
