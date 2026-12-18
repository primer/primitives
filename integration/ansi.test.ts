import {getContrast, getLuminance} from 'color2k'
import {PrimerStyleDictionary} from '../src/primerStyleDictionary.js'
import {docJson} from '../src/platforms/docJson.js'
import {themes} from '../scripts/themes.config.js'
import {getFallbackTheme} from '../scripts/utilities/getFallbackTheme.js'

describe('ANSI neutral colors', () => {
  it.each(themes)('keeps neutrals ordered, readable, and aliased consistently in $theme', async theme => {
    const dictionary = await PrimerStyleDictionary.extend({
      source: theme.source,
      include: theme.include,
      platforms: {
        colors: docJson('ansi.json', undefined, '', {
          theme: [theme.theme, getFallbackTheme(theme.theme)],
        }),
      },
    })
    const {allTokens} = await dictionary.getPlatformTokens('colors')
    const getColor = (name: string): string => {
      const token = allTokens.find(candidate => candidate.name === name)
      if (token?.$type !== 'color' || typeof token.$value !== 'string') {
        throw new Error(`Missing resolved color token: ${name}`)
      }
      return token.$value
    }
    const names = ['black', 'blackBright', 'white', 'whiteBright']
    const luminances = names.map(name => getLuminance(getColor(`ansi-${name}`)))

    for (let index = 1; index < luminances.length; index++) {
      expect(luminances[index], `${names[index]} should be lighter than ${names[index - 1]}`).toBeGreaterThan(
        luminances[index - 1],
      )
    }

    const background = getColor('bgColor-default')
    const minContrast = theme.theme.includes('high-contrast') ? 7 : 4.5
    for (const name of [...names, 'gray']) {
      const contrast = getContrast(getColor(`ansi-${name}`), background)
      expect(contrast, `${name} contrast on bgColor-default`).toBeGreaterThanOrEqual(minContrast)
    }

    for (const [name, alias] of [
      ['black', 'black'],
      ['blackBright', 'black-bright'],
      ['white', 'white'],
      ['whiteBright', 'white-bright'],
      ['gray', 'gray'],
    ]) {
      expect(getColor(`color-ansi-${alias}`)).toBe(getColor(`ansi-${name}`))
    }
  })
})
