import { Boom } from '@hapi/boom'

type OptionalJimpModule = {
	Jimp?: { read: (input: unknown) => Promise<unknown> }
	ResizeStrategy: { BILINEAR?: unknown }
}

const dynamicImport = (name: string): Promise<unknown> => import(name)

export const getImageProcessingLibrary = async () => {
	const [jimp, sharp] = await Promise.all([
		dynamicImport('jimp').catch(() => undefined) as Promise<OptionalJimpModule | undefined>,
		import('sharp').catch(() => undefined)
	])

	if (sharp) {
		return { sharp }
	}

	if (jimp) {
		return { jimp }
	}

	throw new Boom('No image processing library available')
}
