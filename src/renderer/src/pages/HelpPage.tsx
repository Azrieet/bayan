import guideEn from '../../../../docs/USER_GUIDE.en.md?raw'
import guideAr from '../../../../docs/USER_GUIDE.ar.md?raw'
import { useLang } from '@/i18n'
import { Markdown } from '@/components/Markdown'

export function HelpPage() {
  const lang = useLang()
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-8 py-10">
        <div className="guide">
          <Markdown text={lang === 'ar' ? guideAr : guideEn} />
        </div>
      </div>
    </div>
  )
}
