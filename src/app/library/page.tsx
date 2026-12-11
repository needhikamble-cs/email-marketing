import { redirect } from 'next/navigation'

/** The Library opens on Images, like the first item in the sidebar. */
export default function LibraryIndex() {
  redirect('/library/images')
}
