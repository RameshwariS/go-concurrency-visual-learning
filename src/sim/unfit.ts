/** The program is fine, but it does something the simulator can't follow or show. Unlike a GoError, this comes up while it runs. */
export class Unfit extends Error {
  constructor(message: string, /** The label of the line it happens on. */ readonly at?: string) { super(message); }
}
