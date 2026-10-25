import guideEn from '../../../../docs/USER_GUIDE.en.md?raw'
import guideAr from '../../../../docs/USER_GUIDE.ar.md?raw'
import { useLang } from '@/i18n'
import { pageWidth } from '@/components/ui'
import { Markdown } from '@/components/Markdown'

export function HelpPage() {
  const lang = useLang()
  return (
    <div className="h-full overflow-y-auto">
      <div className="page-zoom mx-auto px-8 py-10" style={pageWidth('3xl')}>
        <div className="guide">
          <Markdown text={lang === 'ar' ? guideAr : guideEn} />
        </div>
      </div>
    </div>
  )
}
