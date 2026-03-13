let currentUser = null;
let isAdmin = false;
let currentRoundData = null;
let userPicks = {};

// Auth state observer
auth.onAuthStateChanged((user) => {
    if (user) {
        currentUser = user;
        isAdmin = (user.email === ADMIN_EMAIL);
        showApp();
        loadUserData();
        loadCurrentRound();
        loadLeaderboard();
        loadRoundSelects();
    } else {
        currentUser = null;
        isAdmin = false;
        showLogin();
    }
});

// Screen Management
function showLogin() {
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('signupScreen').classList.add('hidden');
    document.getElementById('appScreen').classList.add('hidden');
}

function showSignup() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('signupScreen').classList.remove('hidden');
    document.getElementById('appScreen').classList.add('hidden');
}

function showApp() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('signupScreen').classList.add('hidden');
    document.getElementById('appScreen').classList.remove('hidden');
    
    if (isAdmin) {
        document.getElementById('adminControls').classList.remove('hidden');
    } else {
        document.getElementById('adminControls').classList.add('hidden');
    }
}

// Authentication
async function login() {
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const errorDiv = document.getElementById('loginError');
    
    try {
        await auth.signInWithEmailAndPassword(email, password);
        errorDiv.textContent = '';
    } catch (error) {
        errorDiv.textContent = error.message;
    }
}

async function signup() {
    const username = document.getElementById('signupUsername').value;
    const email = document.getElementById('signupEmail').value;
    const password = document.getElementById('signupPassword').value;
    const errorDiv = document.getElementById('signupError');
    
    if (!username) {
        errorDiv.textContent = 'Please enter a display name';
        return;
    }
    
    try {
        const userCredential = await auth.createUserWithEmailAndPassword(email, password);
        
        // Set display name
        await userCredential.user.updateProfile({
            displayName: username
        });
        
        // Initialize user data in database
        await database.ref('users/' + userCredential.user.uid).set({
            username: username,
            email: email,
            totalPoints: 0,
            created: Date.now()
        });
        
        errorDiv.textContent = '';
    } catch (error) {
        errorDiv.textContent = error.message;
    }
}

function logout() {
    auth.signOut();
}

// Load user data
async function loadUserData() {
    if (!currentUser) return;
    
    document.getElementById('currentUser').textContent = currentUser.displayName || currentUser.email;
    
    // Ensure user exists in database
    const userRef = database.ref('users/' + currentUser.uid);
    const snapshot = await userRef.once('value');
    
    if (!snapshot.exists()) {
        await userRef.set({
            username: currentUser.displayName || currentUser.email,
            email: currentUser.email,
            totalPoints: 0,
            created: Date.now()
        });
    }
}

// Admin: Create Round
async function createRound() {
    const roundNumber = document.getElementById('roundNumber').value;
    
    if (!roundNumber) {
        alert('Please enter a round number');
        return;
    }
    
    const matches = [];
    for (let i = 1; i <= 3; i++) {
        const home = document.getElementById(`match${i}Home`).value;
        const away = document.getElementById(`match${i}Away`).value;
        const spread = parseFloat(document.getElementById(`match${i}Spread`).value);
        
        if (!home || !away || isNaN(spread)) {
            alert(`Please fill in all fields for Match ${i}`);
            return;
        }
        
        matches.push({
            homeTeam: home,
            awayTeam: away,
            spread: spread
        });
    }
    
    const roundData = {
        roundNumber: parseInt(roundNumber),
        matches: matches,
        status: 'open',
        created: Date.now()
    };
    
    // Check if Grand Final is enabled
    const isGrandFinal = document.getElementById('isGrandFinal').checked;
    if (isGrandFinal) {
        const leaderId = document.getElementById('createRoundLeader').value;
        const challengerId = document.getElementById('createRoundChallenger').value;
        
        if (!leaderId || !challengerId) {
            alert('Please select both leader and challenger for Grand Final');
            return;
        }
        
        if (leaderId === challengerId) {
            alert('Leader and challenger must be different players!');
            return;
        }
        
        // Get user data for handicap calculation
        const leaderSnapshot = await database.ref('users/' + leaderId).once('value');
        const challengerSnapshot = await database.ref('users/' + challengerId).once('value');
        
        const leaderData = leaderSnapshot.val();
        const challengerData = challengerSnapshot.val();
        const handicap = (leaderData.totalPoints || 0) - (challengerData.totalPoints || 0);
        
        roundData.grandFinal = {
            leaderId: leaderId,
            leaderName: leaderData.username,
            challengerId: challengerId,
            challengerName: challengerData.username,
            handicap: handicap,
            leaderPicksRevealed: false
        };
    }
    
    try {
        await database.ref('rounds/' + roundNumber).set(roundData);
        
        const msg = isGrandFinal ? 
            `Grand Final Round ${roundNumber} created! ${roundData.grandFinal.leaderName} vs ${roundData.grandFinal.challengerName} (Handicap: +${roundData.grandFinal.handicap})` :
            'Round created successfully!';
        
        alert(msg);
        
        // Clear inputs
        document.getElementById('roundNumber').value = '';
        document.getElementById('isGrandFinal').checked = false;
        document.getElementById('grandFinalPlayersSelect').classList.add('hidden');
        for (let i = 1; i <= 3; i++) {
            document.getElementById(`match${i}Home`).value = '';
            document.getElementById(`match${i}Away`).value = '';
            document.getElementById(`match${i}Spread`).value = '';
        }
        
        loadCurrentRound();
        loadRoundSelects();
    } catch (error) {
        alert('Error creating round: ' + error.message);
    }
}

// Load current round
async function loadCurrentRound() {
    const roundsRef = database.ref('rounds').orderByChild('status').equalTo('open');
    const snapshot = await roundsRef.once('value');
    
    const roundsDiv = document.getElementById('roundMatches');
    roundsDiv.innerHTML = '';
    
    if (!snapshot.exists()) {
        roundsDiv.innerHTML = '<div class="info-box">📅 No active round at the moment. The admin will post the next round soon. Check back later!</div>';
        document.getElementById('submitPicksBtn').classList.add('hidden');
        document.getElementById('revealedPicks').classList.add('hidden');
        return;
    }
    
    // Get the first open round
    let openRound = null;
    snapshot.forEach((childSnapshot) => {
        if (!openRound) {
            openRound = {
                id: childSnapshot.key,
                ...childSnapshot.val()
            };
        }
    });
    
    if (!openRound) {
        roundsDiv.innerHTML = '<div class="info-box">📅 No active round at the moment. The admin will post the next round soon. Check back later!</div>';
        document.getElementById('submitPicksBtn').classList.add('hidden');
        document.getElementById('revealedPicks').classList.add('hidden');
        return;
    }
    
    currentRoundData = openRound;
    
    // Check if picks have been revealed
    if (openRound.picksRevealed) {
        await displayRevealedPicks(openRound);
    } else {
        document.getElementById('revealedPicks').classList.add('hidden');
    }
    
    // Check if user has already submitted picks
    const userPicksRef = database.ref(`picks/${openRound.id}/${currentUser.uid}`);
    const userPicksSnapshot = await userPicksRef.once('value');
    const hasSubmitted = userPicksSnapshot.exists();
    
    roundsDiv.innerHTML = `<h3>Round ${openRound.roundNumber}</h3>`;
    
    openRound.matches.forEach((match, index) => {
        const matchDiv = document.createElement('div');
        matchDiv.className = 'match';
        
        let pickInfo = '';
        if (hasSubmitted) {
            const userPick = userPicksSnapshot.val();
            const matchPick = userPick.picks[index];
            const isConfidence = userPick.confidencePick === index;
            pickInfo = `
                <div style="margin-top: 1rem; padding: 0.5rem; background: #e8f5e9; border-radius: 5px;">
                    <strong>Your pick:</strong> ${matchPick}
                    ${isConfidence ? '⭐ <strong>(Confidence Pick)</strong>' : ''}
                </div>
            `;
        }
        
        matchDiv.innerHTML = `
            <div class="match-header">Match ${index + 1}</div>
            <div class="match-teams">
                <div class="team">${match.homeTeam}</div>
                <div class="vs">vs</div>
                <div class="team">${match.awayTeam}</div>
            </div>
            <div class="spread">Spread: ${match.spread > 0 ? '+' : ''}${match.spread}</div>
            ${!hasSubmitted ? `
                <div class="pick-options">
                    <label>
                        <input type="radio" name="match${index}" value="${match.homeTeam}" required>
                        ${match.homeTeam}
                    </label>
                    <label>
                        <input type="radio" name="match${index}" value="${match.awayTeam}" required>
                        ${match.awayTeam}
                    </label>
                </div>
                <div class="confidence-pick">
                    <label>
                        <input type="radio" name="confidence" value="${index}">
                        Make this my confidence pick (double points)
                    </label>
                </div>
            ` : pickInfo}
        `;
        
        roundsDiv.appendChild(matchDiv);
    });
    
    if (hasSubmitted) {
        roundsDiv.innerHTML += '<div class="success-message">✓ You have submitted your picks for this round! Results will be posted after the matches.</div>';
        document.getElementById('submitPicksBtn').classList.add('hidden');
    } else {
        document.getElementById('submitPicksBtn').classList.remove('hidden');
    }
    
    // Load submission tracker and pick trends
    await loadSubmissionTracker(openRound.id);
    await loadPickTrends(openRound);
}

// Submit picks
async function submitPicks() {
    if (!currentRoundData) return;
    
    const picks = [];
    let confidencePick = null;
    
    // Collect picks
    for (let i = 0; i < currentRoundData.matches.length; i++) {
        const selected = document.querySelector(`input[name="match${i}"]:checked`);
        if (!selected) {
            alert(`Please make a pick for Match ${i + 1}`);
            return;
        }
        picks.push(selected.value);
    }
    
    // Get confidence pick
    const confidenceSelected = document.querySelector('input[name="confidence"]:checked');
    if (!confidenceSelected) {
        alert('Please select a confidence pick');
        return;
    }
    confidencePick = parseInt(confidenceSelected.value);
    
    try {
        await database.ref(`picks/${currentRoundData.id}/${currentUser.uid}`).set({
            picks: picks,
            confidencePick: confidencePick,
            username: currentUser.displayName || currentUser.email,
            submitted: Date.now()
        });
        
        // Check if this is a Grand Final round and user is the leader
        if (currentRoundData.grandFinal && currentUser.uid === currentRoundData.grandFinal.leaderId) {
            // Auto-reveal leader's picks to challenger
            await database.ref(`rounds/${currentRoundData.id}/grandFinal`).update({
                leaderPicksRevealed: true,
                leaderPicksRevealedAt: Date.now()
            });
        }
        
        alert('Picks submitted successfully!');
        loadCurrentRound();
    } catch (error) {
        alert('Error submitting picks: ' + error.message);
    }
}

// Admin: Load round for scoring
async function loadRoundForScoring() {
    const roundId = document.getElementById('scoreRoundSelect').value;
    if (!roundId) return;
    
    const roundRef = database.ref('rounds/' + roundId);
    const snapshot = await roundRef.once('value');
    const round = snapshot.val();
    
    const scoreInputsDiv = document.getElementById('scoreInputs');
    scoreInputsDiv.innerHTML = '';
    
    round.matches.forEach((match, index) => {
        const inputGroup = document.createElement('div');
        inputGroup.className = 'score-input-group';
        inputGroup.innerHTML = `
            <h3>Match ${index + 1}: ${match.homeTeam} vs ${match.awayTeam}</h3>
            <div class="score-inputs">
                <input type="number" id="score${index}Home" placeholder="${match.homeTeam} Score">
                <input type="number" id="score${index}Away" placeholder="${match.awayTeam} Score">
            </div>
        `;
        scoreInputsDiv.appendChild(inputGroup);
    });
    
    document.getElementById('enterScoresBtn').classList.remove('hidden');
}

// Admin: Enter scores and calculate results
async function enterScores() {
    const roundId = document.getElementById('scoreRoundSelect').value;
    if (!roundId) return;
    
    const roundRef = database.ref('rounds/' + roundId);
    const snapshot = await roundRef.once('value');
    const round = snapshot.val();
    
    const scores = [];
    for (let i = 0; i < round.matches.length; i++) {
        const homeScore = parseInt(document.getElementById(`score${i}Home`).value);
        const awayScore = parseInt(document.getElementById(`score${i}Away`).value);
        
        if (isNaN(homeScore) || isNaN(awayScore)) {
            alert(`Please enter valid scores for Match ${i + 1}`);
            return;
        }
        
        scores.push({ home: homeScore, away: awayScore });
    }
    
    // Calculate results
    const picksRef = database.ref(`picks/${roundId}`);
    const picksSnapshot = await picksRef.once('value');
    
    const results = {};
    
    // Check if this is a Grand Final round
    const isGrandFinal = round.grandFinal ? true : false;
    const grandFinalLeaderId = isGrandFinal ? round.grandFinal.leaderId : null;
    const grandFinalHandicap = isGrandFinal ? round.grandFinal.handicap : 0;
    
    picksSnapshot.forEach((userSnapshot) => {
        const userId = userSnapshot.key;
        const userPicks = userSnapshot.val();
        let points = 0;
        
        userPicks.picks.forEach((pick, index) => {
            const match = round.matches[index];
            const score = scores[index];
            
            // If this is the Grand Final leader, use handicapped spread
            let spreadToUse = match.spread;
            if (isGrandFinal && userId === grandFinalLeaderId) {
                spreadToUse = match.spread + grandFinalHandicap;
            }
            
            // Calculate winner considering spread
            const homeWithSpread = score.home + spreadToUse;
            const winner = homeWithSpread > score.away ? match.homeTeam : match.awayTeam;
            
            const isCorrect = pick === winner;
            const isConfidence = userPicks.confidencePick === index;
            
            if (isCorrect) {
                points += isConfidence ? 2 : 1;
            }
        });
        
        results[userId] = {
            points: points,
            picks: userPicks.picks,
            confidencePick: userPicks.confidencePick,
            username: userPicks.username
        };
    });
    
    // Update round with scores and results
    await roundRef.update({
        scores: scores,
        results: results,
        status: 'completed',
        completed: Date.now()
    });
    
    // If Grand Final, mark it as completed
    if (isGrandFinal) {
        await roundRef.child('grandFinal').update({
            completed: true
        });
    }
    
    // Update user total points
    for (const userId in results) {
        const userRef = database.ref('users/' + userId);
        const userSnapshot = await userRef.once('value');
        const userData = userSnapshot.val();
        
        await userRef.update({
            totalPoints: (userData.totalPoints || 0) + results[userId].points
        });
    }
    
    alert('Scores entered and results calculated!');
    loadLeaderboard();
    loadCurrentRound();
}

// Load leaderboard
async function loadLeaderboard() {
    const usersRef = database.ref('users').orderByChild('totalPoints');
    const snapshot = await usersRef.once('value');
    
    // Get all completed rounds to show round-by-round scores
    const roundsRef = database.ref('rounds');
    const roundsSnapshot = await roundsRef.once('value');
    const completedRounds = [];
    let grandFinalRound = null;
    
    roundsSnapshot.forEach((childSnapshot) => {
        const round = childSnapshot.val();
        if (round.status === 'completed' && round.results) {
            completedRounds.push({
                id: childSnapshot.key,
                roundNumber: round.roundNumber,
                results: round.results,
                grandFinal: round.grandFinal
            });
            
            if (round.grandFinal && round.grandFinal.completed) {
                grandFinalRound = round;
            }
        }
    });
    
    // Sort rounds by round number
    completedRounds.sort((a, b) => a.roundNumber - b.roundNumber);
    
    // Show Grand Final results if exists
    const leaderboardDiv = document.getElementById('leaderboard');
    let grandFinalHTML = '';
    
    if (grandFinalRound && grandFinalRound.grandFinal.completed) {
        const gf = grandFinalRound.grandFinal;
        
        // Get the actual scores from results
        const leaderScore = grandFinalRound.results[gf.leaderId] ? grandFinalRound.results[gf.leaderId].points : 0;
        const challengerScore = grandFinalRound.results[gf.challengerId] ? grandFinalRound.results[gf.challengerId].points : 0;
        
        const leaderWon = leaderScore > challengerScore;
        const challengerWon = challengerScore > leaderScore;
        const tie = leaderScore === challengerScore;
        
        grandFinalHTML = `
            <div style="background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%); padding: 2rem; border-radius: 12px; margin-bottom: 2rem; border: 4px solid #2C1B47;">
                <h3 style="color: #2C1B47; text-align: center; font-size: 1.8rem; margin-bottom: 1.5rem;">
                    🏆 GRAND FINAL RESULT 🏆
                </h3>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; margin-bottom: 1.5rem;">
                    <div style="background: ${leaderWon ? 'linear-gradient(135deg, #2C1B47 0%, #4A2C6B 100%)' : 'rgba(255,255,255,0.9)'}; 
                                color: ${leaderWon ? 'white' : '#2C1B47'}; 
                                padding: 1.5rem; border-radius: 10px; text-align: center;
                                border: ${leaderWon ? '4px solid #FFD700' : '2px solid #e0e0e0'};">
                        <div style="font-size: 1.3rem; margin-bottom: 0.5rem;">${gf.leaderName}</div>
                        <div style="font-size: 3rem; font-weight: bold; margin: 1rem 0;">${leaderScore}</div>
                        <div style="font-size: 0.9rem; opacity: 0.9;">Round ${grandFinalRound.roundNumber} (with +${gf.handicap} handicap)</div>
                        ${leaderWon ? '<div style="background: #FFD700; color: #2C1B47; padding: 0.5rem 1rem; border-radius: 20px; font-weight: bold; margin-top: 1rem; display: inline-block;">👑 CHAMPION</div>' : ''}
                    </div>
                    <div style="background: ${challengerWon ? 'linear-gradient(135deg, #2C1B47 0%, #4A2C6B 100%)' : 'rgba(255,255,255,0.9)'}; 
                                color: ${challengerWon ? 'white' : '#2C1B47'}; 
                                padding: 1.5rem; border-radius: 10px; text-align: center;
                                border: ${challengerWon ? '4px solid #FFD700' : '2px solid #e0e0e0'};">
                        <div style="font-size: 1.3rem; margin-bottom: 0.5rem;">${gf.challengerName}</div>
                        <div style="font-size: 3rem; font-weight: bold; margin: 1rem 0;">${challengerScore}</div>
                        <div style="font-size: 0.9rem; opacity: 0.9;">Round ${grandFinalRound.roundNumber}</div>
                        ${challengerWon ? '<div style="background: #FFD700; color: #2C1B47; padding: 0.5rem 1rem; border-radius: 20px; font-weight: bold; margin-top: 1rem; display: inline-block;">👑 CHAMPION</div>' : ''}
                    </div>
                </div>
                <div style="text-align: center; color: #2C1B47; font-size: 0.95rem;">
                    ${gf.leaderName} played with +${gf.handicap} spread advantage. These scores are included in the season totals below.
                </div>
            </div>
        `;
    }
    
    const users = [];
    snapshot.forEach((childSnapshot) => {
        const user = {
            id: childSnapshot.key,
            ...childSnapshot.val(),
            roundScores: {}
        };
        
        // Get this user's score for each completed round
        completedRounds.forEach((round) => {
            if (round.results[user.id]) {
                user.roundScores[round.roundNumber] = round.results[user.id].points;
            } else {
                user.roundScores[round.roundNumber] = 0;
            }
        });
        
        users.push(user);
    });
    
    // Sort by points descending
    users.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
    
    // Update table header with round columns
    const headerRow = document.getElementById('leaderboardHeader').querySelector('tr');
    headerRow.innerHTML = `
        <th>Rank</th>
        <th>Player</th>
        ${completedRounds.map(r => `<th>R${r.roundNumber}</th>`).join('')}
        <th style="font-weight: 700;">Total</th>
    `;
    
    const tbody = document.getElementById('leaderboardBody');
    tbody.innerHTML = grandFinalHTML;
    
    let currentRank = 1;
    let previousPoints = null;
    
    users.forEach((user, index) => {
        const userPoints = user.totalPoints || 0;
        
        // Handle shared rankings
        if (previousPoints !== null && userPoints < previousPoints) {
            currentRank = index + 1;
        }
        previousPoints = userPoints;
        
        const row = document.createElement('tr');
        const rankDisplay = currentRank === 1 ? '🏆 ' + currentRank : currentRank;
        
        row.innerHTML = `
            <td>${rankDisplay}</td>
            <td>${user.username}</td>
            ${completedRounds.map(r => `<td style="text-align: center;">${user.roundScores[r.roundNumber] || 0}</td>`).join('')}
            <td style="font-weight: 700;">${userPoints}</td>
        `;
        tbody.appendChild(row);
    });
}

// Load round selects
async function loadRoundSelects() {
    const roundsRef = database.ref('rounds');
    const snapshot = await roundsRef.once('value');
    
    const historySelect = document.getElementById('historyRoundSelect');
    const scoreSelect = document.getElementById('scoreRoundSelect');
    const grandFinalSelect = document.getElementById('grandFinalRoundSelect');
    
    historySelect.innerHTML = '<option value="">Select a round</option>';
    scoreSelect.innerHTML = '<option value="">Select Round</option>';
    grandFinalSelect.innerHTML = '<option value="">Select Round for Grand Final</option>';
    
    const rounds = [];
    snapshot.forEach((childSnapshot) => {
        rounds.push({
            id: childSnapshot.key,
            ...childSnapshot.val()
        });
    });
    
    rounds.sort((a, b) => b.roundNumber - a.roundNumber);
    
    rounds.forEach((round) => {
        const option = document.createElement('option');
        option.value = round.id;
        option.textContent = `Round ${round.roundNumber} (${round.status})`;
        historySelect.appendChild(option);
        
        // Grand Final select - show all rounds if admin
        if (isAdmin) {
            const gfOption = document.createElement('option');
            gfOption.value = round.id;
            gfOption.textContent = `Round ${round.roundNumber} (${round.status})`;
            grandFinalSelect.appendChild(gfOption.cloneNode(true));
        }
        
        // Score select - only show open rounds
        if (isAdmin && round.status === 'open') {
            const scoreOption = document.createElement('option');
            scoreOption.value = round.id;
            scoreOption.textContent = `Round ${round.roundNumber}`;
            scoreSelect.appendChild(scoreOption);
        }
    });
}

// Load round history
async function loadRoundHistory() {
    const roundId = document.getElementById('historyRoundSelect').value;
    if (!roundId) {
        document.getElementById('historyContent').innerHTML = '';
        return;
    }
    
    const roundRef = database.ref('rounds/' + roundId);
    const snapshot = await roundRef.once('value');
    const round = snapshot.val();
    
    const historyDiv = document.getElementById('historyContent');
    historyDiv.innerHTML = `<h3>Round ${round.roundNumber}</h3>`;
    
    if (round.status === 'open') {
        historyDiv.innerHTML += '<div class="info-box">⏳ This round is still in progress. Results will appear here once the admin enters the final scores.</div>';
        return;
    }
    
    round.matches.forEach((match, index) => {
        const score = round.scores[index];
        const homeWithSpread = score.home + match.spread;
        const winner = homeWithSpread > score.away ? match.homeTeam : match.awayTeam;
        
        const matchDiv = document.createElement('div');
        matchDiv.className = 'history-match';
        matchDiv.innerHTML = `
            <strong>Match ${index + 1}:</strong> ${match.homeTeam} vs ${match.awayTeam}<br>
            <strong>Spread:</strong> ${match.spread > 0 ? '+' : ''}${match.spread}<br>
            <strong>Score:</strong> ${match.homeTeam} ${score.home} - ${score.away} ${match.awayTeam}<br>
            <strong>Winner (with spread):</strong> ${winner}
        `;
        historyDiv.appendChild(matchDiv);
    });
    
    // Show all user picks and results
    if (round.results) {
        const resultsDiv = document.createElement('div');
        resultsDiv.innerHTML = '<h3>Results</h3>';
        
        const resultsArray = Object.keys(round.results).map(userId => ({
            userId,
            ...round.results[userId]
        }));
        
        resultsArray.sort((a, b) => b.points - a.points);
        
        resultsArray.forEach((result) => {
            const userDiv = document.createElement('div');
            userDiv.className = 'user-pick';
            
            let picksHtml = '<div class="user-pick-header">' + result.username + ' - ' + result.points + ' points</div>';
            
            result.picks.forEach((pick, index) => {
                const match = round.matches[index];
                const score = round.scores[index];
                const homeWithSpread = score.home + match.spread;
                const winner = homeWithSpread > score.away ? match.homeTeam : match.awayTeam;
                const isCorrect = pick === winner;
                const isConfidence = result.confidencePick === index;
                
                picksHtml += `
                    <div>
                        Match ${index + 1}: <strong>${pick}</strong> 
                        ${isConfidence ? '⭐' : ''}
                        <span class="${isCorrect ? 'correct' : 'incorrect'}">
                            ${isCorrect ? '✓' : '✗'}
                        </span>
                    </div>
                `;
            });
            
            userDiv.innerHTML = picksHtml;
            resultsDiv.appendChild(userDiv);
        });
        
        historyDiv.appendChild(resultsDiv);
    }
}

// Initialize on load
document.addEventListener('DOMContentLoaded', () => {
    // Auth state will trigger the appropriate screen
    
    // Add event listener for Grand Final checkbox in create round
    const gfCheckbox = document.getElementById('isGrandFinal');
    if (gfCheckbox) {
        gfCheckbox.addEventListener('change', async function() {
            const gfPlayersDiv = document.getElementById('grandFinalPlayersSelect');
            if (this.checked) {
                // Load users for selection
                const usersRef = database.ref('users');
                const snapshot = await usersRef.once('value');
                
                const leaderSelect = document.getElementById('createRoundLeader');
                const challengerSelect = document.getElementById('createRoundChallenger');
                
                leaderSelect.innerHTML = '<option value="">Select Leader</option>';
                challengerSelect.innerHTML = '<option value="">Select Challenger</option>';
                
                const users = [];
                snapshot.forEach((childSnapshot) => {
                    users.push({
                        id: childSnapshot.key,
                        ...childSnapshot.val()
                    });
                });
                
                // Sort by points descending
                users.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
                
                users.forEach((user) => {
                    const option = document.createElement('option');
                    option.value = user.id;
                    option.textContent = `${user.username} (${user.totalPoints || 0} pts)`;
                    
                    leaderSelect.appendChild(option.cloneNode(true));
                    challengerSelect.appendChild(option);
                });
                
                gfPlayersDiv.classList.remove('hidden');
            } else {
                gfPlayersDiv.classList.add('hidden');
            }
        });
    }
});

// Admin: Reveal picks for current round
async function revealCurrentRoundPicks() {
    const roundsRef = database.ref('rounds').orderByChild('status').equalTo('open');
    const snapshot = await roundsRef.once('value');
    
    if (!snapshot.exists()) {
        alert('No active round to reveal picks for!');
        return;
    }
    
    // Get the first open round
    let openRound = null;
    let openRoundId = null;
    snapshot.forEach((childSnapshot) => {
        if (!openRound) {
            openRoundId = childSnapshot.key;
            openRound = childSnapshot.val();
        }
    });
    
    if (!openRound) {
        alert('No active round to reveal picks for!');
        return;
    }
    
    // Check if there are any picks
    const picksRef = database.ref(`picks/${openRoundId}`);
    const picksSnapshot = await picksRef.once('value');
    
    if (!picksSnapshot.exists()) {
        alert('No picks have been submitted yet for this round!');
        return;
    }
    
    // Mark the round as having picks revealed
    await database.ref(`rounds/${openRoundId}`).update({
        picksRevealed: true,
        picksRevealedAt: Date.now()
    });
    
    alert('Picks revealed! Everyone can now see all predictions.');
    loadCurrentRound();
}

// Display revealed picks
async function displayRevealedPicks(round) {
    const picksRef = database.ref(`picks/${round.id}`);
    const picksSnapshot = await picksRef.once('value');
    
    if (!picksSnapshot.exists()) {
        return;
    }
    
    const revealedPicksDiv = document.getElementById('revealedPicks');
    const contentDiv = document.getElementById('revealedPicksContent');
    revealedPicksDiv.classList.remove('hidden');
    
    contentDiv.innerHTML = '';
    
    // Group picks by match
    const picksByMatch = {};
    
    picksSnapshot.forEach((userSnapshot) => {
        const userPick = userSnapshot.val();
        
        userPick.picks.forEach((pick, index) => {
            if (!picksByMatch[index]) {
                picksByMatch[index] = {
                    match: round.matches[index],
                    picks: {}
                };
            }
            
            if (!picksByMatch[index].picks[pick]) {
                picksByMatch[index].picks[pick] = [];
            }
            
            const isConfidence = userPick.confidencePick === index;
            picksByMatch[index].picks[pick].push({
                username: userPick.username,
                isConfidence: isConfidence
            });
        });
    });
    
    // Display picks for each match
    Object.keys(picksByMatch).forEach((matchIndex) => {
        const matchData = picksByMatch[matchIndex];
        const match = matchData.match;
        
        const matchDiv = document.createElement('div');
        matchDiv.className = 'match';
        matchDiv.style.background = 'linear-gradient(135deg, #f0e6ff 0%, #e6d9ff 100%)';
        
        let picksHtml = `
            <div class="match-header">Match ${parseInt(matchIndex) + 1}: ${match.homeTeam} vs ${match.awayTeam}</div>
            <div class="spread">Spread: ${match.spread > 0 ? '+' : ''}${match.spread}</div>
            <div style="margin-top: 1rem;">
        `;
        
        // Show picks for each team
        [match.homeTeam, match.awayTeam].forEach(team => {
            if (matchData.picks[team]) {
                const pickers = matchData.picks[team];
                picksHtml += `
                    <div style="margin-bottom: 1rem; padding: 0.75rem; background: white; border-radius: 8px; border-left: 4px solid #4A2C6B;">
                        <strong style="color: #2C1B47;">${team} (${pickers.length})</strong>
                        <div style="margin-top: 0.5rem; display: flex; flex-wrap: wrap; gap: 0.5rem;">
                `;
                
                pickers.forEach(picker => {
                    picksHtml += `
                        <span style="padding: 0.25rem 0.75rem; background: ${picker.isConfidence ? '#FFD700' : '#e0e0e0'}; 
                                     border-radius: 20px; font-size: 0.9rem; color: #2C1B47; font-weight: ${picker.isConfidence ? 'bold' : 'normal'};">
                            ${picker.username} ${picker.isConfidence ? '⭐' : ''}
                        </span>
                    `;
                });
                
                picksHtml += `
                        </div>
                    </div>
                `;
            }
        });
        
        picksHtml += '</div>';
        matchDiv.innerHTML = picksHtml;
        contentDiv.appendChild(matchDiv);
    });
    
    // Add legend
    const legendDiv = document.createElement('div');
    legendDiv.style.marginTop = '1rem';
    legendDiv.style.padding = '1rem';
    legendDiv.style.background = '#f9f9f9';
    legendDiv.style.borderRadius = '8px';
    legendDiv.style.fontSize = '0.9rem';
    legendDiv.innerHTML = `
        <strong>Legend:</strong> Regular picks are shown in gray. 
        <span style="background: #FFD700; padding: 0.25rem 0.5rem; border-radius: 5px; margin-left: 0.5rem;">
            ⭐ Confidence picks
        </span> 
        are highlighted in gold and worth double points!
    `;
    contentDiv.appendChild(legendDiv);
}

// Load submission tracker
async function loadSubmissionTracker(roundId) {
    const trackerDiv = document.getElementById('submissionTracker');
    const listDiv = document.getElementById('submissionList');
    
    // Get all users
    const usersRef = database.ref('users');
    const usersSnapshot = await usersRef.once('value');
    
    // Get picks for this round
    const picksRef = database.ref(`picks/${roundId}`);
    const picksSnapshot = await picksRef.once('value');
    
    const submittedUserIds = new Set();
    picksSnapshot.forEach((childSnapshot) => {
        submittedUserIds.add(childSnapshot.key);
    });
    
    const allUsers = [];
    usersSnapshot.forEach((childSnapshot) => {
        allUsers.push({
            id: childSnapshot.key,
            username: childSnapshot.val().username,
            hasSubmitted: submittedUserIds.has(childSnapshot.key)
        });
    });
    
    // Sort by username
    allUsers.sort((a, b) => a.username.localeCompare(b.username));
    
    listDiv.innerHTML = '';
    
    const grid = document.createElement('div');
    grid.style.display = 'grid';
    grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(200px, 1fr))';
    grid.style.gap = '0.75rem';
    
    allUsers.forEach((user) => {
        const userBox = document.createElement('div');
        userBox.style.padding = '0.75rem';
        userBox.style.borderRadius = '8px';
        userBox.style.border = '2px solid ' + (user.hasSubmitted ? '#28a745' : '#e0e0e0');
        userBox.style.background = user.hasSubmitted ? '#d4edda' : '#f9f9f9';
        userBox.style.display = 'flex';
        userBox.style.alignItems = 'center';
        userBox.style.gap = '0.5rem';
        userBox.style.fontWeight = user.hasSubmitted ? '600' : 'normal';
        
        userBox.innerHTML = `
            <span style="font-size: 1.2rem;">${user.hasSubmitted ? '✅' : '⏳'}</span>
            <span>${user.username}</span>
        `;
        
        grid.appendChild(userBox);
    });
    
    listDiv.appendChild(grid);
    trackerDiv.classList.remove('hidden');
}

// Load pick trends (only show if 3+ submissions)
async function loadPickTrends(round) {
    const trendsDiv = document.getElementById('pickTrends');
    const contentDiv = document.getElementById('pickTrendsContent');
    
    // Get picks for this round
    const picksRef = database.ref(`picks/${round.id}`);
    const picksSnapshot = await picksRef.once('value');
    
    const pickCount = picksSnapshot.numChildren();
    
    // Only show if 3 or more people have submitted
    if (pickCount < 3) {
        trendsDiv.classList.add('hidden');
        return;
    }
    
    // Count picks for each team in each match
    const pickCounts = {};
    round.matches.forEach((match, index) => {
        pickCounts[index] = {
            match: match,
            [match.homeTeam]: 0,
            [match.awayTeam]: 0,
            confidenceCount: 0
        };
    });
    
    picksSnapshot.forEach((userSnapshot) => {
        const userPicks = userSnapshot.val();
        userPicks.picks.forEach((pick, index) => {
            pickCounts[index][pick]++;
        });
        pickCounts[userPicks.confidencePick].confidenceCount++;
    });
    
    contentDiv.innerHTML = '';
    
    Object.keys(pickCounts).forEach((matchIndex) => {
        const data = pickCounts[matchIndex];
        const match = data.match;
        
        const matchDiv = document.createElement('div');
        matchDiv.className = 'match';
        matchDiv.style.background = 'linear-gradient(135deg, #f9f9f9 0%, #ffffff 100%)';
        
        const homeCount = data[match.homeTeam];
        const awayCount = data[match.awayTeam];
        const total = homeCount + awayCount;
        
        const homePercent = Math.round((homeCount / total) * 100);
        const awayPercent = Math.round((awayCount / total) * 100);
        
        matchDiv.innerHTML = `
            <div class="match-header">Match ${parseInt(matchIndex) + 1}: ${match.homeTeam} vs ${match.awayTeam}</div>
            <div class="spread">Spread: ${match.spread > 0 ? '+' : ''}${match.spread}</div>
            
            <div style="margin-top: 1rem;">
                <div style="margin-bottom: 1rem;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.25rem;">
                        <strong>${match.homeTeam}</strong>
                        <span>${homeCount} picks (${homePercent}%)</span>
                    </div>
                    <div style="background: #e0e0e0; border-radius: 10px; height: 24px; overflow: hidden;">
                        <div style="background: linear-gradient(135deg, #2C1B47 0%, #4A2C6B 100%); height: 100%; width: ${homePercent}%; transition: width 0.3s;"></div>
                    </div>
                </div>
                
                <div style="margin-bottom: 1rem;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.25rem;">
                        <strong>${match.awayTeam}</strong>
                        <span>${awayCount} picks (${awayPercent}%)</span>
                    </div>
                    <div style="background: #e0e0e0; border-radius: 10px; height: 24px; overflow: hidden;">
                        <div style="background: linear-gradient(135deg, #1B365D 0%, #2C4A6B 100%); height: 100%; width: ${awayPercent}%; transition: width 0.3s;"></div>
                    </div>
                </div>
                
                <div style="padding: 0.5rem; background: #FFF9E6; border-radius: 5px; font-size: 0.9rem;">
                    ⭐ <strong>${data.confidenceCount}</strong> ${data.confidenceCount === 1 ? 'person has' : 'people have'} picked this as their confidence match
                </div>
            </div>
        `;
        
        contentDiv.appendChild(matchDiv);
    });
    
    const note = document.createElement('div');
    note.style.marginTop = '1rem';
    note.style.padding = '0.75rem';
    note.style.background = '#e8f4f8';
    note.style.borderRadius = '8px';
    note.style.fontSize = '0.9rem';
    note.style.color = '#1B365D';
    note.innerHTML = `
        <strong>Note:</strong> These stats show aggregate trends across all ${pickCount} submitted picks. Individual picks remain private until revealed by the admin or after the round is completed.
    `;
    contentDiv.appendChild(note);
    
    trendsDiv.classList.remove('hidden');
}

// Grand Final: Load round for setup
async function loadRoundForGrandFinal() {
    const roundId = document.getElementById('grandFinalRoundSelect').value;
    if (!roundId) {
        document.getElementById('grandFinalSetup').classList.add('hidden');
        return;
    }
    
    // Load all users to populate selects
    const usersRef = database.ref('users');
    const snapshot = await usersRef.once('value');
    
    const leaderSelect = document.getElementById('grandFinalLeader');
    const challengerSelect = document.getElementById('grandFinalChallenger');
    
    leaderSelect.innerHTML = '<option value="">Select Leader</option>';
    challengerSelect.innerHTML = '<option value="">Select Challenger</option>';
    
    snapshot.forEach((childSnapshot) => {
        const user = childSnapshot.val();
        const option = document.createElement('option');
        option.value = childSnapshot.key;
        option.textContent = user.username;
        
        leaderSelect.appendChild(option.cloneNode(true));
        challengerSelect.appendChild(option);
    });
    
    document.getElementById('grandFinalSetup').classList.remove('hidden');
    
    // Check if grand final already enabled for this round
    const roundRef = database.ref('rounds/' + roundId);
    const roundSnapshot = await roundRef.once('value');
    const round = roundSnapshot.val();
    
    if (round.grandFinal) {
        leaderSelect.value = round.grandFinal.leaderId;
        challengerSelect.value = round.grandFinal.challengerId;
        document.getElementById('revealLeaderPicks').classList.remove('hidden');
    }
}

// Grand Final: Enable mode
async function enableGrandFinal() {
    const roundId = document.getElementById('grandFinalRoundSelect').value;
    const leaderId = document.getElementById('grandFinalLeader').value;
    const challengerId = document.getElementById('grandFinalChallenger').value;
    
    if (!roundId || !leaderId || !challengerId) {
        alert('Please select both a leader and challenger!');
        return;
    }
    
    if (leaderId === challengerId) {
        alert('Leader and challenger must be different players!');
        return;
    }
    
    // Get user names and current points
    const leaderSnapshot = await database.ref('users/' + leaderId).once('value');
    const challengerSnapshot = await database.ref('users/' + challengerId).once('value');
    
    const leaderData = leaderSnapshot.val();
    const challengerData = challengerSnapshot.val();
    
    const leaderName = leaderData.username;
    const challengerName = challengerData.username;
    
    // Calculate handicap based on points difference
    const leaderPoints = leaderData.totalPoints || 0;
    const challengerPoints = challengerData.totalPoints || 0;
    const handicap = leaderPoints - challengerPoints;
    
    if (handicap <= 0) {
        alert('Warning: Leader does not have more points than challenger. Grand Final may not make sense.');
    }
    
    // Enable grand final mode for this round
    await database.ref('rounds/' + roundId).update({
        grandFinal: {
            leaderId: leaderId,
            leaderName: leaderName,
            challengerId: challengerId,
            challengerName: challengerName,
            handicap: handicap,
            leaderPicksRevealed: false
        }
    });
    
    alert(`Grand Final enabled! ${leaderName} (${leaderPoints} pts) vs ${challengerName} (${challengerPoints} pts)\nHandicap: +${handicap} spread advantage for ${leaderName}`);
    document.getElementById('revealLeaderPicks').classList.remove('hidden');
    loadCurrentRound();
}

// Grand Final: Reveal leader's picks to challenger
async function revealLeaderPicksToChallenger() {
    const roundId = document.getElementById('grandFinalRoundSelect').value;
    if (!roundId) return;
    
    const roundRef = database.ref('rounds/' + roundId);
    const roundSnapshot = await roundRef.once('value');
    const round = roundSnapshot.val();
    
    if (!round.grandFinal) {
        alert('Grand Final not enabled for this round!');
        return;
    }
    
    // Check if leader has submitted picks
    const leaderPicksRef = database.ref(`picks/${roundId}/${round.grandFinal.leaderId}`);
    const leaderPicksSnapshot = await leaderPicksRef.once('value');
    
    if (!leaderPicksSnapshot.exists()) {
        alert('Leader has not submitted picks yet!');
        return;
    }
    
    // Mark leader picks as revealed
    await roundRef.child('grandFinal').update({
        leaderPicksRevealed: true,
        leaderPicksRevealedAt: Date.now()
    });
    
    alert(`${round.grandFinal.leaderName}'s picks have been revealed to ${round.grandFinal.challengerName}!`);
    loadCurrentRound();
}

// Grand Final: Display for all users
async function displayGrandFinal() {
    const roundsRef = database.ref('rounds').orderByChild('status').equalTo('open');
    const snapshot = await roundsRef.once('value');
    
    let grandFinalRound = null;
    let grandFinalRoundId = null;
    
    snapshot.forEach((childSnapshot) => {
        const round = childSnapshot.val();
        if (round.grandFinal) {
            grandFinalRound = round;
            grandFinalRoundId = childSnapshot.key;
        }
    });
    
    const displayDiv = document.getElementById('grandFinalDisplay');
    const contentDiv = document.getElementById('grandFinalContent');
    
    if (!grandFinalRound) {
        displayDiv.classList.add('hidden');
        return;
    }
    
    const gf = grandFinalRound.grandFinal;
    
    // Check if both have submitted
    const leaderPicksRef = database.ref(`picks/${grandFinalRoundId}/${gf.leaderId}`);
    const challengerPicksRef = database.ref(`picks/${grandFinalRoundId}/${gf.challengerId}`);
    
    const leaderPicksSnapshot = await leaderPicksRef.once('value');
    const challengerPicksSnapshot = await challengerPicksRef.once('value');
    
    const leaderSubmitted = leaderPicksSnapshot.exists();
    const challengerSubmitted = challengerPicksSnapshot.exists();
    
    let picksDisplayHTML = '';
    
    // If both have submitted, show their picks
    if (leaderSubmitted && challengerSubmitted) {
        const leaderPicks = leaderPicksSnapshot.val();
        const challengerPicks = challengerPicksSnapshot.val();
        
        picksDisplayHTML = `
            <div style="background: rgba(255,255,255,0.95); padding: 1.5rem; border-radius: 10px; margin-top: 1rem;">
                <h3 style="color: #2C1B47; text-align: center; margin-bottom: 1rem;">The Picks Are In! 👀</h3>
                <p style="text-align: center; color: #666; margin-bottom: 1.5rem;">
                    ${gf.challengerName} needs to win all 3 matches to become champion!
                </p>
        `;
        
        grandFinalRound.matches.forEach((match, index) => {
            const leaderPick = leaderPicks.picks[index];
            const challengerPick = challengerPicks.picks[index];
            
            picksDisplayHTML += `
                <div style="background: #f9f9f9; padding: 1rem; border-radius: 8px; margin-bottom: 1rem; border-left: 4px solid #4A2C6B;">
                    <div style="font-weight: bold; color: #2C1B47; margin-bottom: 0.5rem;">
                        Match ${index + 1}: ${match.homeTeam} vs ${match.awayTeam}
                    </div>
                    <div style="color: #666; font-size: 0.9rem; margin-bottom: 0.75rem;">
                        Spread: ${match.spread > 0 ? '+' : ''}${match.spread}
                        ${gf.leaderName} gets: ${(match.spread + gf.handicap) > 0 ? '+' : ''}${match.spread + gf.handicap}
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
                        <div style="padding: 0.75rem; background: linear-gradient(135deg, #f0e6ff 0%, #e6d9ff 100%); border-radius: 5px; border: 2px solid #4A2C6B;">
                            <div style="font-size: 0.85rem; color: #666; margin-bottom: 0.25rem;">${gf.leaderName}</div>
                            <div style="font-weight: bold; color: #2C1B47;">${leaderPick}</div>
                        </div>
                        <div style="padding: 0.75rem; background: linear-gradient(135deg, #ffe6e6 0%, #ffd9d9 100%); border-radius: 5px; border: 2px solid #dc3545;">
                            <div style="font-size: 0.85rem; color: #666; margin-bottom: 0.25rem;">${gf.challengerName}</div>
                            <div style="font-weight: bold; color: #2C1B47;">${challengerPick}</div>
                        </div>
                    </div>
                </div>
            `;
        });
        
        picksDisplayHTML += '</div>';
    }
    
    contentDiv.innerHTML = `
        <div style="background: rgba(255,255,255,0.9); padding: 1.5rem; border-radius: 10px; margin-bottom: 1rem;">
            <h3 style="color: #2C1B47; text-align: center; font-size: 1.5rem; margin-bottom: 1rem;">
                ${gf.leaderName} vs ${gf.challengerName}
            </h3>
            <p style="color: #666; text-align: center; margin-bottom: 1rem;">
                ${gf.leaderName} gets a +${gf.handicap} spread advantage (based on ${gf.handicap} point lead)<br>
                <strong>${gf.challengerName} must win all 3 matches to become champion!</strong>
            </p>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
                <div style="text-align: center; padding: 1rem; background: ${leaderSubmitted ? '#d4edda' : '#fff3cd'}; border-radius: 8px;">
                    <strong>${gf.leaderName}</strong><br>
                    ${leaderSubmitted ? '✅ Picks Submitted' : '⏳ Waiting for picks...'}
                </div>
                <div style="text-align: center; padding: 1rem; background: ${challengerSubmitted ? '#d4edda' : '#fff3cd'}; border-radius: 8px;">
                    <strong>${gf.challengerName}</strong><br>
                    ${challengerSubmitted ? '✅ Picks Submitted' : '⏳ Waiting for picks...'}
                </div>
            </div>
        </div>
        ${picksDisplayHTML}
    `;
    
    displayDiv.classList.remove('hidden');
    
    // Show leader's picks to challenger if revealed (and challenger hasn't submitted yet)
    if (gf.leaderPicksRevealed && currentUser.uid === gf.challengerId && leaderSubmitted && !challengerSubmitted) {
        await showLeaderPicksToChallenger(grandFinalRound, grandFinalRoundId, leaderPicksSnapshot.val());
    }
}

// Grand Final: Show leader's picks to challenger
async function showLeaderPicksToChallenger(round, roundId, leaderPicks) {
    const notificationDiv = document.getElementById('challengerNotification');
    const contentDiv = document.getElementById('challengerPicksReveal');
    
    const gf = round.grandFinal;
    
    contentDiv.innerHTML = `
        <p style="margin-bottom: 1rem; color: #2C1B47; font-size: 1.1rem;">
            <strong>${gf.leaderName}'s picks have been revealed to you!</strong> Remember, ${gf.leaderName} gets a +3 spread advantage.
            Going opposite neutralizes their advantage.
        </p>
    `;
    
    round.matches.forEach((match, index) => {
        const leaderPick = leaderPicks.picks[index];
        const isConfidence = leaderPicks.confidencePick === index;
        const oppositePick = leaderPick === match.homeTeam ? match.awayTeam : match.homeTeam;
        
        const matchDiv = document.createElement('div');
        matchDiv.style.cssText = 'background: white; padding: 1rem; border-radius: 8px; margin-bottom: 1rem; border: 2px solid #FFD700;';
        matchDiv.innerHTML = `
            <div style="font-weight: bold; color: #4A2C6B; margin-bottom: 0.5rem;">
                Match ${index + 1}: ${match.homeTeam} vs ${match.awayTeam}
            </div>
            <div style="color: #1B365D; margin-bottom: 0.5rem;">
                Spread: ${match.spread > 0 ? '+' : ''}${match.spread} → ${gf.leaderName} gets: ${(match.spread + gf.handicap) > 0 ? '+' : ''}${match.spread + gf.handicap}
            </div>
            <div style="padding: 0.75rem; background: linear-gradient(135deg, #f0e6ff 0%, #e6d9ff 100%); border-radius: 5px; margin-bottom: 0.5rem;">
                <strong>${gf.leaderName} picked:</strong> ${leaderPick} ${isConfidence ? '⭐ (Confidence)' : ''}
            </div>
            <div style="padding: 0.75rem; background: #e8f4f8; border-radius: 5px;">
                <strong>💡 Opposite pick:</strong> ${oppositePick} ${isConfidence ? '⭐ (Confidence)' : ''}
            </div>
        `;
        contentDiv.appendChild(matchDiv);
    });
    
    notificationDiv.classList.remove('hidden');
}

// Update loadCurrentRound to check for Grand Final
const originalLoadCurrentRound = loadCurrentRound;
loadCurrentRound = async function() {
    await originalLoadCurrentRound();
    await displayGrandFinal();
};

// Grand Final: Calculate results when entering scores
async function calculateGrandFinalResults(roundId, round, scores) {
    if (!round.grandFinal) return;
    
    const gf = round.grandFinal;
    
    // Get picks
    const leaderPicksRef = database.ref(`picks/${roundId}/${gf.leaderId}`);
    const challengerPicksRef = database.ref(`picks/${roundId}/${gf.challengerId}`);
    
    const leaderPicksSnapshot = await leaderPicksRef.once('value');
    const challengerPicksSnapshot = await challengerPicksRef.once('value');
    
    if (!leaderPicksSnapshot.exists() || !challengerPicksSnapshot.exists()) {
        return; // Can't calculate without both picks
    }
    
    const leaderPicks = leaderPicksSnapshot.val();
    const challengerPicks = challengerPicksSnapshot.val();
    
    let leaderPoints = 0;
    let challengerPoints = 0;
    
    const matchResults = [];
    
    round.matches.forEach((match, index) => {
        const score = scores[index];
        
        // Normal calculation (for challenger and regular leaderboard)
        const homeWithSpread = score.home + match.spread;
        const normalWinner = homeWithSpread > score.away ? match.homeTeam : match.awayTeam;
        
        // Leader's calculation (with +3 handicap on spread)
        const leaderAdjustedSpread = match.spread + gf.handicap;
        const homeWithLeaderSpread = score.home + leaderAdjustedSpread;
        const leaderWinner = homeWithLeaderSpread > score.away ? match.homeTeam : match.awayTeam;
        
        const leaderPick = leaderPicks.picks[index];
        const challengerPick = challengerPicks.picks[index];
        const isLeaderConfidence = leaderPicks.confidencePick === index;
        const isChallengerConfidence = challengerPicks.confidencePick === index;
        
        const leaderCorrect = leaderPick === leaderWinner;
        const challengerCorrect = challengerPick === normalWinner;
        
        const leaderMatchPoints = leaderCorrect ? (isLeaderConfidence ? 2 : 1) : 0;
        const challengerMatchPoints = challengerCorrect ? (isChallengerConfidence ? 2 : 1) : 0;
        
        leaderPoints += leaderMatchPoints;
        challengerPoints += challengerMatchPoints;
        
        matchResults.push({
            leaderWinner: leaderWinner,
            normalWinner: normalWinner,
            leaderCorrect: leaderCorrect,
            challengerCorrect: challengerCorrect,
            leaderMatchPoints: leaderMatchPoints,
            challengerMatchPoints: challengerMatchPoints
        });
    });
    
    // Store Grand Final results
    await database.ref(`rounds/${roundId}/grandFinal`).update({
        leaderPoints: leaderPoints,
        challengerPoints: challengerPoints,
        matchResults: matchResults,
        completed: true,
        winner: leaderPoints > challengerPoints ? gf.leaderName : (challengerPoints > leaderPoints ? gf.challengerName : 'Tie')
    });
}



