// STAND-IN for native/flesh.c. Step 2 of the plan: the animals' skin and
// wounds. Until then nobody is drawn, though everybody is there.
export class Flesh {
    constructor(card) { this.card = card; }
    resize() {}
    upload() {}
    present() { return false; }
}
