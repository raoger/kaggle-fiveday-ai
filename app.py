import os
import time
import requests
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# In-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}
CACHE_DURATION = 300  # 5 minutes in seconds

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def parse_feed_xml(xml_content):
    try:
        # Atom feed uses namespace xmlns="http://www.w3.org/2005/Atom"
        root = ET.fromstring(xml_content)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry_node in root.findall('atom:entry', ns):
            id_node = entry_node.find('atom:id', ns)
            title_node = entry_node.find('atom:title', ns)
            updated_node = entry_node.find('atom:updated', ns)
            content_node = entry_node.find('atom:content', ns)
            
            # Find alternate link
            link_href = ""
            for link in entry_node.findall('atom:link', ns):
                if link.attrib.get('rel') == 'alternate' or not link.attrib.get('rel'):
                    link_href = link.attrib.get('href', '')
                    break
            
            entry_id = id_node.text if id_node is not None else ""
            title = title_node.text if title_node is not None else ""
            updated = updated_node.text if updated_node is not None else ""
            content = content_node.text if content_node is not None else ""
            
            entries.append({
                "id": entry_id,
                "title": title,
                "updated": updated,
                "link": link_href,
                "content": content
            })
        return entries
    except Exception as e:
        print(f"Error parsing XML: {e}")
        return []

def get_release_notes(force_refresh=False):
    now = time.time()
    if force_refresh or not cache["data"] or (now - cache["last_fetched"] > CACHE_DURATION):
        try:
            response = requests.get(FEED_URL, timeout=10)
            if response.status_code == 200:
                entries = parse_feed_xml(response.content)
                if entries:
                    cache["data"] = entries
                    cache["last_fetched"] = now
                else:
                    if not cache["data"]:
                        cache["data"] = []
            else:
                if not cache["data"]:
                    cache["data"] = []
        except Exception as e:
            print(f"Error fetching feed: {e}")
            if not cache["data"]:
                cache["data"] = []
    return cache["data"]

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def api_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    data = get_release_notes(force_refresh=force_refresh)
    return jsonify({
        "success": True,
        "last_fetched": cache["last_fetched"],
        "data": data
    })

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True, use_reloader=False)
