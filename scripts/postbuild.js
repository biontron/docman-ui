
/*
#  ========================================================================
#  LICENSE AGREEMENT:
#  This software is distributed WITHOUT ANY WARRANTY and without even the
#  implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. 
#  ========================================================================
#  This copy of an ISR (a kind of extended InfraStructure Repository) 
#  is licensed under the Affero General Public License (AGPL) v3
#  ("the License"). See the License for details about distribution rights, 
#  modification and transformation of it.
#  
#  ========================================================================
#  All rights reserved by bintellix GmbH, Germany
#  ========================================================================
#  @Author: Aaron König, Eduard Huber
#  @Version: 0.5
#  ======================================================================== 
*/

const fs = require("fs");
const path = require("path");

// Pfad zur index.html Datei
const filePath = path.join(__dirname, "../build", "index.html");

// Lese die Datei
fs.readFile(filePath, "utf8", (err, data) => {
	if (err) {
		console.error("postbuild: Error at reading from file:", err);
		return console.log(err);
	}

	// Ersetze alle <link> Tags durch selbstschließende Tags
    const corrected = data
        .replace(/<meta(?!.*\/>)([^>]*)>/gi, "<meta$1/>")
        .replace(/<img(?!.*\/>)([^>]*)>/gi, "<img$1/>")
        .replace(/<link(?!.*\/>)([^>]*)>/gi, "<link$1/>")
        .replace(/<input(?!.*\/>)([^>]*)>/gi, "<input$1/>")
        .replace(/<br(?!.*\/>)([^>]*)>/gi, "<br$1/>")
        .replace(/<hr(?!.*\/>)([^>]*)>/gi, "<hr$1/>");

	// Schreibe die modifizierte Datei zurück
	fs.writeFile(filePath, corrected, "utf8", (err) => {
        if (err) {
            console.error("postbuild: Error at writing to file:", err);
            return;
        }
		console.log("postbuild: Updated index.html to be valid XHTML/XML.");
	});
});