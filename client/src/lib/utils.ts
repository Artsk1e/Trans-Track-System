import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// The design system defines typography utilities such as `text-h1` and
// `text-button-label`. By default tailwind-merge treats any unknown `text-*`
// class as a text colour, so combining one of them with e.g. `text-white`
// silently dropped the colour (dark text on dark buttons). Registering them as
// font-size utilities keeps colour and size classes independent.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'h1',
            'h2',
            'h3',
            'body',
            'body-large',
            'stat-value',
            'small-caption',
            'button-label',
            'button-label-sm',
          ],
        },
      ],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}