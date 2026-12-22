import { cn } from '@/lib/ui/cn'
import styles from './Brand.module.css'

type BrandProps = {
  className?: string
  /** Set it when the brand is already named beside it or by its link. */
  decorative?: boolean
}

const naming = (decorative: boolean) => decorative
  ? { 'aria-hidden': true as const }
  : { role: 'img' as const, 'aria-label': 'Vesconte' }

/**
 * Both official versions share one drawing: the light one is the wedges alone, the dark
 * one is the disc with its rays. The brand tokens hide the parts a theme does not use.
 */
function SymbolShapes() {
  return (
    <>
      <circle className={styles.disc} cx="130" cy="130" r="130" />
      <path className={styles.rays} d="M38.0761 38.0761A130 130 0 0 1 80.2512 9.8957L119.5 199L174.8888 7.9959A130 130 0 0 1 184.5288 11.9889L129.5 194L218.1608 34.4611A130 130 0 0 1 225.5389 41.8392L139.5 192L247.7239 74.8541A130 130 0 0 1 252.2375 85.7507L120 227Z" />
      <path className={styles.wedges} d="M252.2375,85.7507A130 130 0 1 1 38.0761,38.0761L120 227ZM80.2512,9.8957A130 130 0 0 1 174.8888,7.9959L119.5 199ZM184.5288,11.9889A130 130 0 0 1 218.1608,34.4611L129.5 194ZM225.5389,41.8392A130 130 0 0 1 247.7239,74.8541L139.5 192Z" />
    </>
  )
}

/** The round symbol. 26px wide by default. */
export function BrandSymbol({ className, decorative = false }: BrandProps) {
  return (
    <svg viewBox="-2 -2 264 264" className={cn(styles.symbol, className)} {...naming(decorative)}>
      <SymbolShapes />
    </svg>
  )
}

/** Symbol and name, 112px wide by default. */
export function BrandLogo({ className, decorative = false }: BrandProps) {
  return (
    <svg viewBox="-2 -2 1280.5 264" className={cn(styles.logo, className)} {...naming(decorative)}>
      <SymbolShapes />
      <g className={styles.word} transform="translate(340 54.5)">
        <path d="M0 0H39.8L83 107.8 126.2 0H165.5L104 150H61.5Z" />
        <path transform="translate(147 31.5)" d="M117 62.5L33.5 72.1C38.8 85.8 50.2 92 63.4 92C74.6 92 84.4 87.6 92.4 78.1L113.8 96.6C100.7 112.8 83.8 121 62 121C25.6 121 0 95.6 0 60.5C0 26.4 25.9 0 60.6 0C95.9 0 119.2 25.4 117 62.5ZM32.5 50L83.5 44.1C79.8 33.6 71.2 27.1 59.4 27.1C45.9 27.1 35.6 35.9 32.5 50Z" />
        <path transform="translate(269 31.5)" d="M102 19.5L84.3 40.1C73.8 31.7 61.9 26.9 50.3 26.9C40.7 26.9 36.2 30.1 36.2 35.5C36.2 41.5 44 43.3 63.4 47.1C94.8 53.1 104.7 64.9 104.7 83.7C104.7 106.3 85.1 121 55 121C32.4 121 14.7 114.2 0 100.9L18 79C29.5 89 43 94.2 56.7 94.2C66.7 94.2 72.1 91.2 72.1 85.5C72.1 79.6 65.3 77.3 47.8 74C18.6 68.5 4.1 59.8 4.1 37.2C4.1 14.8 23.8 0 52.3 0C71.2 0 89.4 7 102 19.5Z" />
        <path transform="translate(381 31.5)" d="M109 26.5L85.7 45.7C79.2 36.6 71.8 31.1 60.2 31.1C44.7 31.1 33.1 43.5 33.1 60.5C33.1 77.5 44.7 89.9 60.2 89.9C71.8 89.9 79.2 84.4 85.7 75.3L109 94.5C97.8 111 81.9 121 59.8 121C26.1 121 0 95.4 0 60.5C0 25.6 26.1 0 59.8 0C81.9 0 97.8 10 109 26.5Z" />
        <path transform="translate(490 31.5)" d="M60 0C94.2 0 120 26.1 120 60.5S94.2 121 60 121S0 94.9 0 60.5S25.8 0 60 0ZM60 30.4C44.1 30.4 32.3 43.4 32.3 60.5S44.1 90.6 60 90.6S87.7 77.6 87.7 60.5S75.9 30.4 60 30.4Z" />
        <path transform="translate(623 31.5)" d="M0 2.5H31V16.3C38.8 5.9 50.6 0 64.6 0C91.8 0 108.4 19.3 108.4 50V118.5H75V55.7C75 39.9 67.9 30.4 55.2 30.4C42 30.4 33.3 40.8 33.3 56.4V118.5H0Z" />
        <path transform="translate(739 0)" d="M15 0H47.4V34H75V60.9H47.4V106.9C47.4 116.9 51.8 121.1 62.4 121.1H75V150H55.6C28.2 150 15 137.6 15 111.2V60.9H0V34H15Z" />
        <path transform="translate(819.5 31.5)" d="M117 62.5L33.5 72.1C38.8 85.8 50.2 92 63.4 92C74.6 92 84.4 87.6 92.4 78.1L113.8 96.6C100.7 112.8 83.8 121 62 121C25.6 121 0 95.6 0 60.5C0 26.4 25.9 0 60.6 0C95.9 0 119.2 25.4 117 62.5ZM32.5 50L83.5 44.1C79.8 33.6 71.2 27.1 59.4 27.1C45.9 27.1 35.6 35.9 32.5 50Z" />
      </g>
    </svg>
  )
}
