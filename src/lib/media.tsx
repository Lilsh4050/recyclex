import { supabase } from './supabase'
import { Empty, Form, useLoad } from './ui'

const TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
}

/** Redraws photos on a canvas, which shrinks them and drops camera metadata such as GPS position. */
async function clean(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file
  const img = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = img.width * k
  c.height = img.height * k
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not read the image'))), 'image/jpeg', 0.85))
}

export async function upload(bucket: 'job-media' | 'center-docs' | 'avatars', folder: string, prefix: string, file: File) {
  if (!TYPES[file.type]) throw new Error('Use a JPG, PNG, WebP, MP4 or WebM file')
  if (file.size > 20 * 1024 * 1024) throw new Error('The file is larger than 20 MB')
  const body = await clean(file)
  const { error } = await supabase.storage
    .from(bucket)
    .upload(`${folder}/${prefix}${crypto.randomUUID()}.${TYPES[body.type]}`, body, { contentType: body.type })
  if (error) throw new Error(error.message)
}

/** Private files, shown through links that expire after five minutes. */
export function Gallery({
  bucket = 'job-media',
  folder,
  add,
}: {
  bucket?: 'job-media' | 'center-docs'
  folder: string
  add?: 'problem' | 'before' | 'after' | 'document'
}) {
  const { data, error, reload } = useLoad(async () => {
    const list = await supabase.storage.from(bucket).list(folder)
    if (list.error) throw new Error(list.error.message)
    if (!list.data.length) return []
    const links = await supabase.storage.from(bucket).createSignedUrls(
      list.data.map((f) => `${folder}/${f.name}`),
      300,
    )
    if (links.error) throw new Error(links.error.message)
    return list.data.map((f, i) => ({ name: f.name, url: links.data[i].signedUrl ?? '' }))
  }, [folder])
  return (
    <div>
      {error && <p className="error">{error}</p>}
      {data?.length === 0 && !add && <Empty>No files.</Empty>}
      <div className="gallery">
        {data?.map((f) => (
          <figure key={f.name}>
            {/\.(mp4|webm)$/.test(f.name) ? (
              // biome-ignore lint/a11y/useMediaCaption: photos and videos uploaded by users have no captions
              <video src={f.url} controls />
            ) : f.name.endsWith('.pdf') ? (
              <a href={f.url} target="_blank" rel="noreferrer">
                Open PDF
              </a>
            ) : (
              <a href={f.url} target="_blank" rel="noreferrer">
                <img src={f.url} alt="Attached file" />
              </a>
            )}
            {bucket === 'job-media' && <figcaption>{f.name.split('-')[0]}</figcaption>}
          </figure>
        ))}
      </div>
      {add && (
        <Form
          kind="secondary"
          submit="Upload"
          onSubmit={async (form) => {
            await upload(bucket, folder, add === 'document' ? '' : `${add}-`, form.get('file') as File)
            await reload()
          }}
        >
          <label>
            {add === 'document' ? 'Verification document (JPG, PNG or PDF)' : `Add a ${add} photo or video`}
            <input
              type="file"
              name="file"
              required
              accept={add === 'document' ? 'image/jpeg,image/png,application/pdf' : 'image/*,video/mp4,video/webm'}
            />
          </label>
        </Form>
      )}
    </div>
  )
}

/** A technician's photo, with an upload control for those allowed to change it. */
export function Avatar({ tech, name, editable }: { tech: string; name: string; editable?: boolean }) {
  const { data, error, reload } = useLoad(async () => {
    const list = await supabase.storage.from('avatars').list(tech, { limit: 1, sortBy: { column: 'created_at', order: 'desc' } })
    if (list.error) throw new Error(list.error.message)
    if (!list.data.length) return ''
    const link = await supabase.storage.from('avatars').createSignedUrl(`${tech}/${list.data[0].name}`, 300)
    if (link.error) throw new Error(link.error.message)
    return link.data.signedUrl
  }, [tech])
  return (
    <div className="person">
      {data ? (
        <img className="avatar" src={data} alt={name} />
      ) : (
        <span className="avatar" aria-hidden="true">
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      {error && <p className="error">{error}</p>}
      {editable && (
        <details>
          <summary>Change photo</summary>
          <Form
            kind="secondary"
            submit="Upload photo"
            onSubmit={async (form) => {
              const file = form.get('photo') as File
              if (!file.type.startsWith('image/')) throw new Error('Choose a photo')
              await upload('avatars', tech, '', file)
              await reload()
            }}
          >
            <label>
              Photo
              <input type="file" name="photo" required accept="image/jpeg,image/png,image/webp" />
            </label>
          </Form>
        </details>
      )}
    </div>
  )
}
