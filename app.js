import { auth, googleProvider, db } from "./firebase.js";

import {
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
    collection,
    addDoc,
    getDocs,
    doc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const loginSection = document.getElementById("loginSection");
const appSection = document.getElementById("appSection");
const signInBtn = document.getElementById("signInBtn");
const signOutBtn = document.getElementById("signOutBtn");
const addBalanceBtn = document.getElementById("addBalanceBtn");
const balancesGrid = document.getElementById("balancesGrid");

let balancesUnsubscribe = null;
let transactionsUnsubscribe = null;
let currentBalanceId = null;

const tileUnsubscribers = new Map();
const balanceNames = new Map();


// ------------------------------------
// GOOGLE SIGN IN
// ------------------------------------

signInBtn.addEventListener("click", async () => {

    try {
        await signInWithPopup(auth, googleProvider);

    } catch (error) {
        alert("Sign-in failed: " + error.message);
    }

});

signOutBtn.addEventListener("click", async () => {

    try {
        await signOut(auth);

    } catch (error) {
        alert("Sign-out failed: " + error.message);
    }

});


// ------------------------------------
// AUTHENTICATION STATE
// ------------------------------------

onAuthStateChanged(auth, user => {

    // Stop existing listeners
    for (const unsubscribe of tileUnsubscribers.values()) {
        unsubscribe();
    }

    tileUnsubscribers.clear();
    balanceNames.clear();

    if (balancesUnsubscribe) {
        balancesUnsubscribe();
        balancesUnsubscribe = null;
    }

    if (transactionsUnsubscribe) {
        transactionsUnsubscribe();
        transactionsUnsubscribe = null;
    }

    currentBalanceId = null;

    // Reset the dashboard
    balancesGrid.innerHTML = "";
    balancesGrid.style.display = "grid";

    document.querySelector(".dashboard-header").style.display = "flex";

    const detailSection = document.getElementById("detailSection");

    if (detailSection) {
        detailSection.style.display = "none";
    }

    if (user) {

        loginSection.style.display = "none";
        appSection.style.display = "block";
        signOutBtn.style.display = "block";

        loadBalances();

    } else {

        loginSection.style.display = "block";
        appSection.style.display = "none";
        signOutBtn.style.display = "none";

    }

});


// ------------------------------------
// LOAD BALANCES
// ------------------------------------

function loadBalances() {

    const balancesRef = collection(db, "balances");

    balancesUnsubscribe = onSnapshot(balancesRef, snapshot => {

        const currentIds = new Set(
            snapshot.docs.map(balanceDoc => balanceDoc.id)
        );

        // Remove listeners and tiles for deleted balances
        for (const [id, unsubscribe] of tileUnsubscribers) {

            if (!currentIds.has(id)) {

                unsubscribe();
                tileUnsubscribers.delete(id);
                balanceNames.delete(id);

                const tile = document.getElementById("tile-" + id);

                if (tile) {
                    tile.remove();
                }

            }

        }

        if (snapshot.empty) {

            balancesGrid.innerHTML = `
                <div class="empty-message">
                    You haven't created any balances yet.
                    <br><br>
                    Click "+ New Balance" to get started.
                </div>
            `;

            return;

        }

        // Remove empty-state message
        const emptyMessage = balancesGrid.querySelector(".empty-message");

        if (emptyMessage) {
            emptyMessage.remove();
        }

        snapshot.forEach(balanceDoc => {

            const balance = balanceDoc.data();
            const balanceId = balanceDoc.id;

            // Keep the latest name available to tile functions
            balanceNames.set(balanceId, balance.name);

            if (!tileUnsubscribers.has(balanceId)) {

                loadBalanceTile(balanceId);

            } else {

                const tile = document.getElementById("tile-" + balanceId);

                if (tile) {
                    tile.querySelector("h3").textContent = balance.name;
                }

            }

        });

    }, error => {

        alert("Unable to load balances: " + error.message);

    });

}


// ------------------------------------
// LOAD INDIVIDUAL BALANCE TILE
// ------------------------------------

function loadBalanceTile(balanceId) {

    const transactionsRef = collection(
        db,
        "balances",
        balanceId,
        "transactions"
    );

    const unsubscribe = onSnapshot(transactionsRef, snapshot => {

        let total = 0;

        snapshot.forEach(transactionDoc => {

            const transaction = transactionDoc.data();

            if (transaction.type === "increase") {
                total += transaction.amountCents;
            } else {
                total -= transaction.amountCents;
            }

        });

        const name = balanceNames.get(balanceId) || "Balance";

        let tile = document.getElementById("tile-" + balanceId);

        if (!tile) {

            tile = document.createElement("div");
            tile.id = "tile-" + balanceId;
            tile.className = "balance-tile";

            balancesGrid.appendChild(tile);

        }

       tile.innerHTML = `
            <div>
                <h3 style="overflow-wrap:anywhere; margin-bottom:10px;"></h3>

                <div style="display:flex; gap:5px; margin-bottom:18px;">
                    <button class="edit-tile-btn secondary-btn"
                        style="padding:5px 8px; font-size:12px;">
                        Edit
                    </button>
                    <button class="delete-tile-btn secondary-btn"
                        style="padding:5px 8px; font-size:12px;">
                        Delete
                    </button>
                </div>
            </div>

            <div class="balance-amount">
                ${formatCurrency(total)}
            </div>

            <p style="color:#888; font-size:13px; margin-bottom:0;">
                ${snapshot.size} transactions
            </p>
        `;

        tile.querySelector("h3").textContent = name;

        tile.onclick = () => {
            openBalance(balanceId);
        };

        tile.querySelector(".edit-tile-btn").onclick = event => {

            event.stopPropagation();

            editBalanceName(
                balanceId,
                balanceNames.get(balanceId)
            );

        };

        tile.querySelector(".delete-tile-btn").onclick = event => {

            event.stopPropagation();

            deleteBalance(
                balanceId,
                balanceNames.get(balanceId)
            );

        };

    }, error => {

        console.error("Unable to load balance:", error);

    });

    tileUnsubscribers.set(balanceId, unsubscribe);

}


// ------------------------------------
// CURRENCY FORMATTING
// ------------------------------------

function formatCurrency(cents) {

    return new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency: "AUD"
    }).format(cents / 100);

}


// ------------------------------------
// CREATE NEW BALANCE
// ------------------------------------

addBalanceBtn.addEventListener("click", async () => {

    const name = prompt("Enter a name for this balance:");

    if (!name || !name.trim()) return;

    try {

        await addDoc(collection(db, "balances"), {
            name: name.trim(),
            createdAt: serverTimestamp()
        });

    } catch (error) {

        alert("Unable to create balance: " + error.message);

    }

});


// ------------------------------------
// EDIT BALANCE NAME
// ------------------------------------

async function editBalanceName(balanceId, oldName) {

    const newName = prompt("Enter the new name:", oldName);

    if (!newName || !newName.trim()) return;

    try {

        await updateDoc(doc(db, "balances", balanceId), {
            name: newName.trim()
        });

    } catch (error) {

        alert("Unable to rename balance: " + error.message);

    }

}


// ------------------------------------
// DELETE BALANCE AND TRANSACTIONS
// ------------------------------------

async function deleteBalance(balanceId, name) {

    const confirmed = confirm(
        `Permanently delete "${name}" and all its transactions?\n\nThis cannot be undone.`
    );

    if (!confirmed) return;

    try {

        const transactionsRef = collection(
            db,
            "balances",
            balanceId,
            "transactions"
        );

        const snapshot = await getDocs(transactionsRef);

        for (const transactionDoc of snapshot.docs) {
            await deleteDoc(transactionDoc.ref);
        }

        await deleteDoc(doc(db, "balances", balanceId));

    } catch (error) {

        alert("Unable to delete balance: " + error.message);

    }

}


// ------------------------------------
// OPEN BALANCE
// ------------------------------------

function openBalance(balanceId) {

    currentBalanceId = balanceId;

    const name = balanceNames.get(balanceId) || "Balance";

    if (transactionsUnsubscribe) {
        transactionsUnsubscribe();
        transactionsUnsubscribe = null;
    }

    let detailSection = document.getElementById("detailSection");

    if (!detailSection) {

        detailSection = document.createElement("section");
        detailSection.id = "detailSection";

        appSection.appendChild(detailSection);

    }

    detailSection.style.display = "block";

    balancesGrid.style.display = "none";

    document.querySelector(".dashboard-header").style.display = "none";

    detailSection.innerHTML = `
        <button id="backBtn" class="secondary-btn">← Back to balances</button>

        <h2 id="detailTitle"></h2>

        <div class="balance-tile" style="margin:20px 0;">
            <p style="color:#777; margin-top:0;">Current balance</p>
            <div id="detailTotal" class="balance-amount">$0.00</div>
        </div>

        <div style="display:flex; gap:10px; margin-bottom:25px; flex-wrap:wrap;">
           <button id="addSpendBtn" class="primary-btn">+ Increase</button>
           <button id="addPaymentBtn" class="secondary-btn">+ Decrease</button>
        </div>

        <h3>Transactions</h3>

        <div id="transactionsList"></div>
    `;

    document.getElementById("detailTitle").textContent = name;

    document.getElementById("backBtn").addEventListener("click", () => {

        if (transactionsUnsubscribe) {
            transactionsUnsubscribe();
            transactionsUnsubscribe = null;
        }

        currentBalanceId = null;

        detailSection.style.display = "none";

        balancesGrid.style.display = "grid";

        document.querySelector(".dashboard-header").style.display = "flex";

    });

    document.getElementById("addSpendBtn").addEventListener("click", () => {
        addTransaction(balanceId, "increase");
    });

    document.getElementById("addPaymentBtn").addEventListener("click", () => {
        addTransaction(balanceId, "decrease");
    });

    loadTransactions(balanceId);

}


// ------------------------------------
// ADD TRANSACTION
// ------------------------------------

async function addTransaction(balanceId, type) {

    const description = prompt(
        type === "increase" ? "Description of increase:" : "Description of decrease"
    );

    if (!description || !description.trim()) return;

    const amountInput = prompt("Enter amount in dollars:");

    if (!amountInput || !amountInput.trim()) return;

    const amount = Number(amountInput.replace(/[$,\s]/g, ""));

    if (!Number.isFinite(amount) || amount <= 0) {

        alert("Please enter a valid positive amount.");

        return;

    }

    const amountCents = Math.round(amount * 100);

    try {

        await addDoc(
            collection(db, "balances", balanceId, "transactions"),
            {
                description: description.trim(),
                type: type,
                amountCents: amountCents,
                createdAt: serverTimestamp()
            }
        );

    } catch (error) {

        alert("Unable to add transaction: " + error.message);

    }

}


// ------------------------------------
// LOAD TRANSACTIONS
// ------------------------------------

function loadTransactions(balanceId) {

    const transactionsRef = collection(
        db,
        "balances",
        balanceId,
        "transactions"
    );

    transactionsUnsubscribe = onSnapshot(transactionsRef, snapshot => {

        let total = 0;

        const transactions = [];

        snapshot.forEach(transactionDoc => {

            const data = transactionDoc.data();

            if (data.type === "increase") {
                total += data.amountCents;
            } else {
                total -= data.amountCents;
            }

            transactions.push({
                id: transactionDoc.id,
                ...data
            });

        });

        document.getElementById("detailTotal").textContent =
            formatCurrency(total);

        const list = document.getElementById("transactionsList");

        list.innerHTML = "";

        if (transactions.length === 0) {

            list.innerHTML = `
                <div class="empty-message">
                    No transactions yet.
                </div>
            `;

            return;

        }

        // Sort newest transactions first
        transactions.sort((a, b) => {

            const timeA = a.createdAt?.toMillis?.() || 0;
            const timeB = b.createdAt?.toMillis?.() || 0;

            return timeB - timeA;

        });

        transactions.forEach(transaction => {

            const row = document.createElement("div");

            row.className = "balance-tile";
            row.style.marginBottom = "10px";
            row.style.minHeight = "auto";

            const amount = transaction.type === "increase"
                ? transaction.amountCents
                : -transaction.amountCents;

            row.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:15px;">

                    <div style="flex:1; min-width:0;">
                        <div class="transaction-description"
                            style="font-weight:600; overflow-wrap:anywhere;"></div>

                        <div style="font-size:12px; color:#888; margin-top:5px;">
                            ${transaction.type === "increase" ? "Increase" : "Decrease"}
                        </div>
                    </div>

                    <div style="font-weight:600; white-space:nowrap;">
                        ${formatCurrency(amount)}
                    </div>

                    <div style="display:flex; gap:5px;">
                        <button class="edit-transaction-btn secondary-btn"
                            style="padding:5px 8px; font-size:12px;">
                            Edit
                        </button>

                        <button class="delete-transaction-btn secondary-btn"
                            style="padding:5px 8px; font-size:12px;">
                            Delete
                        </button>
                    </div>

                </div>
            `;

            row.querySelector(".transaction-description").textContent =
                transaction.description;

            row.querySelector(".edit-transaction-btn").addEventListener("click", () => {
                editTransaction(balanceId, transaction);
            });

            row.querySelector(".delete-transaction-btn").addEventListener("click", () => {
                deleteTransaction(balanceId, transaction.id);
            });

            list.appendChild(row);

        });

    }, error => {

        alert("Unable to load transactions: " + error.message);

    });

}


// ------------------------------------
// EDIT TRANSACTION
// ------------------------------------

async function editTransaction(balanceId, transaction) {

    const description = prompt(
        "Edit description:",
        transaction.description
    );

    if (!description || !description.trim()) return;

    const amountInput = prompt(
        "Edit amount in dollars:",
        (transaction.amountCents / 100).toFixed(2)
    );

    if (!amountInput || !amountInput.trim()) return;

    const amount = Number(amountInput.replace(/[$,\s]/g, ""));

    if (!Number.isFinite(amount) || amount <= 0) {

        alert("Please enter a valid positive amount.");

        return;

    }

    try {

        await updateDoc(
            doc(db, "balances", balanceId, "transactions", transaction.id),
            {
                description: description.trim(),
                amountCents: Math.round(amount * 100)
            }
        );

    } catch (error) {

        alert("Unable to edit transaction: " + error.message);

    }

}


// ------------------------------------
// DELETE TRANSACTION
// ------------------------------------

async function deleteTransaction(balanceId, transactionId) {

    if (!confirm("Delete this transaction permanently?")) return;

    try {

        await deleteDoc(
            doc(db, "balances", balanceId, "transactions", transactionId)
        );

    } catch (error) {

        alert("Unable to delete transaction: " + error.message);

    }

}
