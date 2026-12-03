import { z } from 'zod'
import {
  pricelistDeleteResponseSchema,
  pricelistListResponseSchema,
  pricelistSectionMutationResponseSchema,
  pricelistServiceMutationResponseSchema,
  type PricelistSection,
  type PricelistSectionRow,
  type PricelistService,
  type SectionInput,
  type ServiceInput,
} from '@detailing-admin/shared'
import { unwrap } from './api-client'
import {
  deleteApiPricelistSectionsId,
  deleteApiPricelistServicesId,
  getApiPricelist,
  patchApiPricelistSectionsId,
  patchApiPricelistServicesId,
  postApiPricelistSections,
  postApiPricelistServices,
} from './generated/pricelist/pricelist'

export type { PricelistSection, PricelistSectionRow, PricelistService }

type PricelistApiResult = z.infer<typeof pricelistListResponseSchema>
type SectionMutationResult = z.infer<typeof pricelistSectionMutationResponseSchema>
type ServiceMutationResult = z.infer<typeof pricelistServiceMutationResponseSchema>
type PricelistDeleteResult = z.infer<typeof pricelistDeleteResponseSchema>

export function fetchPricelist(): Promise<PricelistApiResult> {
  return unwrap<PricelistApiResult>(() => getApiPricelist())
}

export function createSection(payload: SectionInput): Promise<SectionMutationResult> {
  return unwrap<SectionMutationResult>(() => postApiPricelistSections(payload))
}

export function updateSection(id: number, payload: SectionInput): Promise<SectionMutationResult> {
  return unwrap<SectionMutationResult>(() => patchApiPricelistSectionsId(String(id), payload))
}

export function deleteSection(id: number): Promise<PricelistDeleteResult> {
  return unwrap<PricelistDeleteResult>(() => deleteApiPricelistSectionsId(String(id)))
}

export function createService(payload: ServiceInput): Promise<ServiceMutationResult> {
  return unwrap<ServiceMutationResult>(() => postApiPricelistServices(payload))
}

export function updateService(id: number, payload: ServiceInput): Promise<ServiceMutationResult> {
  return unwrap<ServiceMutationResult>(() => patchApiPricelistServicesId(String(id), payload))
}

export function deleteService(id: number): Promise<PricelistDeleteResult> {
  return unwrap<PricelistDeleteResult>(() => deleteApiPricelistServicesId(String(id)))
}
