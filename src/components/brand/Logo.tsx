/**
 * The official Envirocare Labs logo (files in /public/brand). The artwork has a pale surround, so
 * it always sits on a white or near-white surface. On dark backgrounds use <LogoTile>.
 */

/** The full logo: emblem, name and "Test with Trust". Width follows the parent; height keeps the ratio. */
export function BrandLogo({ className = '', priority = false }: { className?: string; priority?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/envirocare-logo.png"
      alt="Envirocare Labs. Test with Trust."
      width={1100}
      height={298}
      decoding="async"
      loading={priority ? 'eager' : 'lazy'}
      draggable={false}
      className={`h-auto select-none ${className}`}
    />
  )
}

/** Just the round emblem, for tight spaces (phone header, small badges). */
export function BrandEmblem({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/envirocare-emblem.png"
      alt="Envirocare Labs"
      width={size}
      height={size}
      decoding="async"
      draggable={false}
      className={`select-none ${className}`}
      style={{ width: size, height: size }}
    />
  )
}

/** The full logo on a white rounded tile, for dark backgrounds such as the green sidebar. */
export function LogoTile({ className = '' }: { className?: string }) {
  return (
    <span className={`block rounded-2xl bg-white px-3 py-2.5 shadow-[0_6px_18px_-8px_rgba(0,0,0,0.5)] ${className}`}>
      <BrandLogo className="w-full" priority />
    </span>
  )
}
