import SectionsLoading from '@/components/data/SectionsLoading'

export default function Loading() {
  return <SectionsLoading facts={['Health', 'Coverage']} tables={['Countries']} aside="Readings" />
}
