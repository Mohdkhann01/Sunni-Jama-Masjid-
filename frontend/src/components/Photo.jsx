import { useState } from 'react'
export function Photo({ name, initial = '', required = false }) {
  const [photo, set] = useState(initial),
    [error, fail] = useState('')
  async function read(e) {
    const input = e.target,
      file = input.files[0]
    if (!file) return
    input.setCustomValidity('Wait for image processing')
    try {
      if (file.size > 10000000) throw Error('Choose an image under 10 MB.')
      const img = await createImageBitmap(file),
        c = document.createElement('canvas'),
        scale = Math.min(1, 960 / Math.max(img.width, img.height))
      c.width = Math.max(1, img.width * scale)
      c.height = Math.max(1, img.height * scale)
      const ctx = c.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img, 0, 0, c.width, c.height)
      img.close()
      const result = c.toDataURL('image/jpeg', 0.72)
      if (result.length > 470000) throw Error('Choose a smaller photo.')
      input.setCustomValidity('')
      set(result)
      fail('')
    } catch {
      fail('Unable to read photo. Choose a smaller image.')
      input.setCustomValidity('Choose a smaller image.')
    }
  }
  return (
    <>
      <input type="hidden" name={name} value={photo} />
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        required={required && !photo}
        onChange={read}
      />
      {photo && <img className="vphoto" alt="Preview" src={photo} />}
      {error && <small role="alert">{error}</small>}
    </>
  )
}
