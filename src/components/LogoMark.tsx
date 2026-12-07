type LogoMarkProps = {
  size?: 'sm' | 'lg'
}

export function LogoMark({ size = 'sm' }: LogoMarkProps) {
  const large = size === 'lg'
  return (
    <div
      className={`shrink-0 bg-white grid place-items-center ${
        large
          ? 'h-20 px-3 rounded-3xl shadow-xl'
          : 'h-12 px-1.5 rounded-xl shadow-[0_2px_10px_rgba(0,0,0,0.15)]'
      }`}
    >
      <img
        src="/jm-logo.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        className={`${large ? 'h-14' : 'h-10'} w-auto select-none`}
      />
    </div>
  )
}
