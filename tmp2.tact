contract Test(owner: Address) {
    owner: Address;
    init { self.owner = owner; }
}
